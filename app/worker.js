import { connect } from 'cloudflare:sockets'

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function toBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

function encodeMimeHeader(str) {
  return `=?UTF-8?B?${toBase64Utf8(str)}?=`
}

function wrapBase64(b64) {
  return b64.replace(/(.{76})/g, '$1\r\n')
}

function extractEmail(fromStr) {
  const m = String(fromStr || '').match(/<([^>]+)>/)
  return (m ? m[1] : String(fromStr || '')).trim()
}

function dotStuff(str) {
  return str.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..')
}

/**
 * Lightweight zero-dependency SMTPS client using native Cloudflare TCP Sockets.
 * Works directly with Zoho SMTP (smtp.zoho.com:465, TLS on).
 */
async function sendSmtpEmail({ host, port, user, pass, from, to, replyTo, subject, text, html }) {
  const socket = connect({ hostname: host, port: Number(port) || 465 }, { secureTransport: 'on' })
  const reader = socket.readable.getReader()
  const writer = socket.writable.getWriter()
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let buffer = ''

  async function readResponse() {
    while (true) {
      const lines = buffer.split('\r\n')
      // Complete SMTP response ends on a line matching "XYZ <text>" (space at index 3)
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i])) {
          const resp = lines.slice(0, i + 1).join('\r\n')
          buffer = lines.slice(i + 1).join('\r\n')
          const code = Number(lines[i].slice(0, 3))
          if (code >= 400) {
            throw new Error(`SMTP error ${code}: ${resp}`)
          }
          return resp
        }
      }
      const { value, done } = await reader.read()
      if (done) {
        if (buffer) return buffer
        throw new Error('SMTP connection closed unexpectedly')
      }
      buffer += decoder.decode(value, { stream: true })
    }
  }

  async function sendCmd(cmd) {
    await writer.write(encoder.encode(cmd + '\r\n'))
    return readResponse()
  }

  try {
    await readResponse() // greeting 220
    await sendCmd('EHLO tagore-sufi.workers.dev')
    await sendCmd('AUTH LOGIN')
    await sendCmd(toBase64Utf8(user))
    await sendCmd(toBase64Utf8(pass))

    const envelopeFrom = extractEmail(from) || user
    await sendCmd(`MAIL FROM:<${envelopeFrom}>`)
    await sendCmd(`RCPT TO:<${to}>`)
    await sendCmd('DATA')

    const boundary = `----=_Part_${Date.now()}_${Math.random().toString(36).slice(2)}`
    const fromHeader = from.includes('<')
      ? from.replace(/^"?([^"<]+?)"?\s*</, (_, name) => `${encodeMimeHeader(name.trim())} <`)
      : from

    const headers = [
      `From: ${fromHeader}`,
      `To: <${to}>`,
      ...(replyTo ? [`Reply-To: <${replyTo}>`] : []),
      `Subject: ${encodeMimeHeader(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ].join('\r\n')

    const body = [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(toBase64Utf8(text)),
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(toBase64Utf8(html)),
      `--${boundary}--`,
    ].join('\r\n')

    const message = dotStuff(`${headers}\r\n\r\n${body}`)
    await writer.write(encoder.encode(message + '\r\n.\r\n'))
    await readResponse() // 250 OK
    await sendCmd('QUIT')
  } finally {
    try { reader.releaseLock() } catch {}
    try { writer.releaseLock() } catch {}
    try { await socket.close() } catch {}
  }
}

const STATS_KEY = '_stats/tracker.json'

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24)
}

async function readStats(bucket) {
  if (!bucket) return { totalSongViews: 0, totalAudioPlays: 0, uniqueIpHashes: [], updatedAt: null }
  const obj = await bucket.get(STATS_KEY)
  if (!obj) return { totalSongViews: 0, totalAudioPlays: 0, uniqueIpHashes: [], updatedAt: null }
  try {
    const parsed = await obj.json()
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

function publicStats(stats) {
  return {
    totalSongViews: stats.totalSongViews,
    totalAudioPlays: stats.totalAudioPlays,
    totalUniqueVisitors: stats.uniqueIpHashes.length,
    updatedAt: stats.updatedAt,
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)

    // Analytics endpoints backed by R2 (_stats/tracker.json)
    if (url.pathname === '/api/stats' && request.method === 'GET') {
      try {
        const stats = await readStats(env.AUDIO_BUCKET)
        return Response.json(publicStats(stats), {
          headers: { 'Cache-Control': 'no-store' },
        })
      } catch (err) {
        return Response.json({ error: err?.message || 'Failed to read stats' }, { status: 500 })
      }
    }

    if (url.pathname === '/api/track' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}))
        const type = String(body.type || '')
        if (!['visit', 'song_view', 'audio_play'].includes(type)) {
          return Response.json({ error: 'Invalid tracking type' }, { status: 400 })
        }

        const stats = await readStats(env.AUDIO_BUCKET)
        const ip =
          request.headers.get('CF-Connecting-IP') ||
          request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
          'unknown'
        const ipHash = await sha256Hex(`tagore-sufi:${ip}`)

        if (!stats.uniqueIpHashes.includes(ipHash)) {
          stats.uniqueIpHashes.push(ipHash)
          // Keep hash list bounded for safety
          if (stats.uniqueIpHashes.length > 50000) {
            stats.uniqueIpHashes = stats.uniqueIpHashes.slice(-50000)
          }
        }

        if (type === 'song_view') {
          stats.totalSongViews += 1
        } else if (type === 'audio_play') {
          stats.totalAudioPlays += 1
        }
        stats.updatedAt = new Date().toISOString()

        if (env.AUDIO_BUCKET) {
          const putPromise = env.AUDIO_BUCKET.put(STATS_KEY, JSON.stringify(stats), {
            httpMetadata: { contentType: 'application/json' },
          })
          if (ctx?.waitUntil) {
            ctx.waitUntil(putPromise)
          } else {
            await putPromise
          }
        }

        return Response.json(publicStats(stats), {
          headers: { 'Cache-Control': 'no-store' },
        })
      } catch (err) {
        console.error('Track API Error:', err?.message)
        return Response.json({ error: 'Tracking failed' }, { status: 500 })
      }
    }

    // Serve audio files directly from R2 bucket (tagore-sufi) with HTTP Range support
    if (url.pathname.startsWith('/audio/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', { status: 405 })
      }

      const rawPath = decodeURIComponent(url.pathname.slice('/audio/'.length))
      if (!rawPath || rawPath.includes('..')) {
        return new Response('Invalid audio path', { status: 400 })
      }

      if (!env.AUDIO_BUCKET) {
        // Fallback to static assets if R2 binding is not attached
        return env.ASSETS.fetch(request)
      }

      const rangeHeader = request.headers.get('Range')
      const ifNoneMatch = request.headers.get('If-None-Match')
      const getOpts = rangeHeader ? { range: request.headers } : undefined

      // Primary lookup under `audio/<file>` (current R2 bucket layout),
      // with fallback to root `<file>` in case files are uploaded without the prefix.
      const r2Key = `audio/${rawPath}`
      let object = await env.AUDIO_BUCKET.get(r2Key, getOpts)
      if (!object) {
        object = await env.AUDIO_BUCKET.get(rawPath, getOpts)
      }

      if (!object) {
        // Fallback to static assets if the object isn't in R2 yet
        const assetResp = await env.ASSETS.fetch(request)
        const fallbackHeaders = new Headers(assetResp.headers)
        fallbackHeaders.set('X-Audio-Source', 'assets')
        return new Response(assetResp.body, {
          status: assetResp.status,
          statusText: assetResp.statusText,
          headers: fallbackHeaders,
        })
      }

      if (!rangeHeader && ifNoneMatch && ifNoneMatch === object.httpEtag) {
        return new Response(null, {
          status: 304,
          headers: {
            ETag: object.httpEtag,
            'Cache-Control': 'public, max-age=31536000, immutable',
            'X-Audio-Source': 'r2',
          },
        })
      }

      const headers = new Headers()
      object.writeHttpMetadata(headers)
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'audio/mpeg')
      }
      headers.set('Accept-Ranges', 'bytes')
      headers.set('Cache-Control', 'public, max-age=31536000, immutable')
      headers.set('ETag', object.httpEtag)
      headers.set('X-Audio-Source', 'r2')

      if (rangeHeader && object.range) {
        const rangeLength =
          typeof object.range.length === 'number'
            ? object.range.length
            : typeof object.range.suffix === 'number'
              ? Math.min(object.range.suffix, object.size)
              : object.size - (object.range.offset || 0)
        const start =
          typeof object.range.offset === 'number'
            ? object.range.offset
            : object.size - rangeLength
        const end = start + rangeLength - 1
        headers.set('Content-Range', `bytes ${start}-${end}/${object.size}`)
        headers.set('Content-Length', String(rangeLength))
        return new Response(request.method === 'HEAD' ? null : object.body, {
          status: 206,
          headers,
        })
      }

      headers.set('Content-Length', String(object.size))
      return new Response(request.method === 'HEAD' ? null : object.body, {
        status: 200,
        headers,
      })
    }

    if (url.pathname === '/api/appointment') {
      if (request.method !== 'POST') {
        return Response.json({ error: 'Method Not Allowed' }, { status: 405 })
      }

      try {
        const data = await request.json().catch(() => ({}))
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

        if (!String(name).trim() || !String(contact).trim() || !String(email).trim()) {
          return Response.json(
            { error: 'নাম, যোগাযোগের নম্বর এবং ইমেইল আবশ্যক।' },
            { status: 400 }
          )
        }

        const host = env.SMTP_HOST || 'smtp.zoho.com'
        const port = Number(env.SMTP_PORT) || 465
        const user = env.SMTP_USER || 'hello@sadiqalam.com'
        const pass = env.SMTP_PASS || ''
        const from = env.SMTP_FROM || '"রবি ও সুফি" <hello@sadiqalam.com>'
        const to = env.APPOINTMENT_TO || 'hello@sadiqalam.com'

        if (!pass) {
          return Response.json(
            { error: 'ইমেইল সার্ভার (SMTP_PASS) কনফিগার করা হয়নি।' },
            { status: 500 }
          )
        }

        await sendSmtpEmail({
          host,
          port,
          user,
          pass,
          from,
          to,
          replyTo: String(email).trim(),
          subject: `নতুন সোহবত সাক্ষাৎকারের আবেদন: ${String(name).trim()}`,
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

        // Best-effort confirmation email to participant
        try {
          await sendSmtpEmail({
            host,
            port,
            user,
            pass,
            from,
            to: String(email).trim(),
            replyTo: to,
            subject: 'আপনার ৩০ মিনিটের আধ্যাত্মিক সংলাপ (সোহবত) আবেদন পৌঁছেছে',
            text: [
              `প্রিয় ${String(name).trim()},`,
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
  <h2 style="color: #144d3f;">প্রিয় ${escapeHtml(String(name).trim())},</h2>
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

        return Response.json({ success: true, emailSent: true })
      } catch (err) {
        console.error('Worker Appointment Error:', err?.message)
        return Response.json(
          { error: 'সাক্ষাৎকারের আবেদন পাঠানো যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।' },
          { status: 500 }
        )
      }
    }

    return env.ASSETS.fetch(request)
  },
}
