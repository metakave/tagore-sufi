import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import nodemailer from 'nodemailer'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const appointmentsCsvPath = path.resolve(__dirname, 'appointments.csv')
const trackerJsonPath = path.resolve(__dirname, 'tracker.json')

function readLocalStats() {
  try {
    if (!fs.existsSync(trackerJsonPath)) {
      return { totalSongViews: 0, totalAudioPlays: 0, uniqueIpHashes: [], updatedAt: null }
    }
    const parsed = JSON.parse(fs.readFileSync(trackerJsonPath, 'utf-8'))
    return {
      totalSongViews: Number(parsed.totalSongViews) || 0,
      totalAudioPlays: Number(parsed.totalAudioPlays) || 0,
      uniqueIpHashes: Array.isArray(parsed.uniqueIpHashes) ? parsed.uniqueIpHashes : [],
      updatedAt: parsed.updatedAt || null,
    }
  } catch {
    return { totalSongViews: 0, totalAudioPlays: 0, uniqueIpHashes: [], updatedAt: null }
  }
}

function publicLocalStats(stats) {
  return {
    totalSongViews: stats.totalSongViews,
    totalAudioPlays: stats.totalAudioPlays,
    totalUniqueVisitors: stats.uniqueIpHashes.length,
    updatedAt: stats.updatedAt,
  }
}

if (!fs.existsSync(appointmentsCsvPath)) {
  fs.writeFileSync(
    appointmentsCsvPath,
    'Timestamp,Chapter,Name,Contact,Email,PreferredDate,PreferredTime,Topic,Message\n',
    'utf-8'
  )
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function appointmentApiPlugin(env) {
  const smtpHost = env.SMTP_HOST || 'smtp.zoho.com'
  const smtpPort = Number(env.SMTP_PORT) || 465
  const smtpSecure = env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : smtpPort === 465
  const smtpUser = env.SMTP_USER || ''
  const smtpPass = env.SMTP_PASS || ''
  const smtpFrom = env.SMTP_FROM || '"রবি ও সুফি" <hello@sadiqalam.com>'
  const appointmentTo = env.APPOINTMENT_TO || 'hello@sadiqalam.com'

  const createTransporter = () =>
    nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    })

  return {
    name: 'appointment-api',
    configureServer(server) {
      server.middlewares.use('/api/stats', (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Method Not Allowed' }))
          return
        }
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(JSON.stringify(publicLocalStats(readLocalStats())))
      })

      server.middlewares.use('/api/track', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Method Not Allowed' }))
          return
        }
        let body = ''
        req.on('data', (chunk) => { body += chunk })
        req.on('end', () => {
          try {
            const data = JSON.parse(body || '{}')
            const type = String(data.type || '')
            if (!['visit', 'song_view', 'audio_play'].includes(type)) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Invalid tracking type' }))
              return
            }
            const stats = readLocalStats()
            const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'local'
            const ipHash = crypto.createHash('sha256').update(`tagore-sufi:${ip}`).digest('hex').slice(0, 24)
            if (!stats.uniqueIpHashes.includes(ipHash)) {
              stats.uniqueIpHashes.push(ipHash)
            }
            if (type === 'song_view') stats.totalSongViews += 1
            else if (type === 'audio_play') stats.totalAudioPlays += 1
            stats.updatedAt = new Date().toISOString()
            fs.writeFileSync(trackerJsonPath, JSON.stringify(stats, null, 2), 'utf-8')
            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.setHeader('Cache-Control', 'no-store')
            res.end(JSON.stringify(publicLocalStats(stats)))
          } catch {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Tracking failed' }))
          }
        })
      })

      server.middlewares.use('/api/appointment', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Method Not Allowed' }))
          return
        }

        let body = ''
        req.on('data', (chunk) => {
          body += chunk
        })

        req.on('end', async () => {
          try {
            const data = JSON.parse(body || '{}')
            const {
              chapter = '',
              name = '',
              contact = '',
              email = '',
              preferredDate = '',
              preferredTime = '',
              topic = '',
              message = '',
            } = data

            if (!name.trim() || !contact.trim() || !email.trim()) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'নাম, যোগাযোগের নম্বর এবং ইমেইল আবশ্যক।' }))
              return
            }

            // 1. Always append to local CSV backup
            const q = (val) => `"${String(val).replace(/"/g, '""').trim()}"`
            const row = [
              new Date().toISOString(),
              chapter,
              name,
              contact,
              email,
              preferredDate,
              preferredTime,
              topic,
              message,
            ]
              .map(q)
              .join(',') + '\n'
            fs.appendFileSync(appointmentsCsvPath, row, 'utf-8')

            // 2. Send emails via Zoho SMTP if credentials are configured
            let emailSent = false
            if (smtpUser && smtpPass) {
              const transporter = createTransporter()

              await transporter.sendMail({
                from: smtpFrom,
                to: appointmentTo,
                replyTo: email.trim(),
                subject: `নতুন সোহবত সাক্ষাৎকারের আবেদন: ${name.trim()}`,
                text: [
                  '«রবি ও সুফি» বই থেকে একটি নতুন ৩০ মিনিটের আধ্যাত্মিক সংলাপ (সোহবত) আবেদন এসেছে।',
                  '',
                  `অধ্যায়: ${chapter || 'উল্লেখ নেই'}`,
                  `নাম: ${name}`,
                  `ফোন / WhatsApp: ${contact}`,
                  `ইমেইল: ${email}`,
                  `পছন্দের তারিখ: ${preferredDate || 'উল্লেখ নেই'}`,
                  `পছন্দের সময়: ${preferredTime || 'উল্লেখ নেই'}`,
                  `আলোচনার বিষয়: ${topic || 'উল্লেখ নেই'}`,
                  `বার্তা: ${message || 'নেই'}`,
                ].join('\n'),
                html: `
<div style="font-family: 'Hind Siliguri', sans-serif; color: #1a2e28; line-height: 1.7;">
  <h2 style="color: #144d3f; margin-bottom: 8px;">নতুন ৩০ মিনিটের সোহবত আবেদন</h2>
  <p style="margin-top: 0; color: #555;">«রবি ও সুফি» রিডার অ্যাপ থেকে এই আবেদনটি পাঠানো হয়েছে।</p>
  <table style="border-collapse: collapse; width: 100%; max-width: 560px;">
    <tr><td style="padding: 6px 0; font-weight: bold; width: 150px;">অধ্যায়:</td><td style="padding: 6px 0;">${escapeHtml(chapter || 'উল্লেখ নেই')}</td></tr>
    <tr><td style="padding: 6px 0; font-weight: bold;">নাম:</td><td style="padding: 6px 0;">${escapeHtml(name)}</td></tr>
    <tr><td style="padding: 6px 0; font-weight: bold;">ফোন / WhatsApp:</td><td style="padding: 6px 0;">${escapeHtml(contact)}</td></tr>
    <tr><td style="padding: 6px 0; font-weight: bold;">ইমেইল:</td><td style="padding: 6px 0;">${escapeHtml(email)}</td></tr>
    <tr><td style="padding: 6px 0; font-weight: bold;">পছন্দের তারিখ:</td><td style="padding: 6px 0;">${escapeHtml(preferredDate || 'উল্লেখ নেই')}</td></tr>
    <tr><td style="padding: 6px 0; font-weight: bold;">পছন্দের সময়:</td><td style="padding: 6px 0;">${escapeHtml(preferredTime || 'উল্লেখ নেই')}</td></tr>
    <tr><td style="padding: 6px 0; font-weight: bold;">আলোচনার বিষয়:</td><td style="padding: 6px 0;">${escapeHtml(topic || 'উল্লেখ নেই')}</td></tr>
    <tr><td style="padding: 6px 0; font-weight: bold; vertical-align: top;">বার্তা:</td><td style="padding: 6px 0;">${escapeHtml(message || 'নেই').replace(/\n/g, '<br/>')}</td></tr>
  </table>
</div>`,
              })
              emailSent = true

              // Best-effort confirmation email to participant
              try {
                await transporter.sendMail({
                  from: smtpFrom,
                  to: email.trim(),
                  replyTo: appointmentTo,
                  subject: 'আপনার ৩০ মিনিটের আধ্যাত্মিক সংলাপ (সোহবত) আবেদন পৌঁছেছে',
                  text: [
                    `প্রিয় ${name.trim()},`,
                    '',
                    '«রবি ও সুফি» বই থেকে আপনার ৩০ মিনিটের আধ্যাত্মিক সংলাপ (সোহবত)-এর আবেদনটি আমরা পেয়েছি।',
                    'আমি শীঘ্রই আপনার ইমেইল বা WhatsApp-এ যোগাযোগ করে সাক্ষাৎকারের সময় নিশ্চিত করব।',
                    '',
                    'এটি সম্পূর্ণ বিনামূল্যে। তবে আপনার সামর্থ্য অনুযায়ী একটি দাতব্য অনুদান (সাদাকাহ) দিতে উৎসাহিত করা হয়—যার সম্পূর্ণ অর্থ জনকল্যাণমূলক কাজে ব্যয় করা হবে।',
                    'আপনার সকল তথ্য ও আলাপ সম্পূর্ণ গোপন রাখা হবে।',
                    '',
                    'শুভেচ্ছান্তে,',
                    'সাদিক মোহাম্মদ আলম',
                    'hello@sadiqalam.com',
                  ].join('\n'),
                  html: `
<div style="font-family: 'Hind Siliguri', sans-serif; color: #2b2419; line-height: 1.75; max-width: 560px;">
  <h2 style="color: #144d3f;">প্রিয় ${escapeHtml(name.trim())},</h2>
  <p>«রবি ও সুফি» বই থেকে আপনার ৩০ মিনিটের <strong>আধ্যাত্মিক সংলাপ (সোহবত)</strong>-এর আবেদনটি আমরা পেয়েছি। আমি শীঘ্রই আপনার ইমেইল বা WhatsApp-এ যোগাযোগ করে সাক্ষাৎকারের সময় নিশ্চিত করব।</p>
  <p style="background: #f4e8c1; padding: 12px 14px; border-left: 3px solid #144d3f; border-radius: 6px;">
    এটি সম্পূর্ণ বিনামূল্যে। তবে আপনার সামর্থ্য অনুযায়ী একটি দাতব্য অনুদান (সাদাকাহ) দিতে উৎসাহিত করা হয়—যার সম্পূর্ণ অর্থ জনকল্যাণমূলক কাজে ব্যয় করা হবে।
  </p>
  <p style="color: #555; font-size: 14px;">আপনার সকল তথ্য ও আলাপ সম্পূর্ণ গোপন রাখা হবে।</p>
  <p style="margin-top: 20px;">শুভেচ্ছান্তে,<br/><strong>সাদিক মোহাম্মদ আলম</strong><br/>hello@sadiqalam.com</p>
</div>`,
                })
              } catch (confirmErr) {
                console.warn('Participant confirmation email failed:', confirmErr?.message)
              }
            }

            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: true, emailSent }))
          } catch (err) {
            console.error('Appointment API Error:', err?.message)
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'সাক্ষাৎকারের আবেদন পাঠানো যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।' }))
          }
        })
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '')
  return {
    plugins: [react(), appointmentApiPlugin(env)],
    server: {
      proxy: {
        '/audio': {
          target: 'https://tagore-meets-sufi.metamorphosis-odoo.workers.dev',
          changeOrigin: true,
        },
      },
    },
  }
})
