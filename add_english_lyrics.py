#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Add exact English translations from tagore-song-translations-2005-2020-updated.md to chapters 1-19."""
import json
import re

EN_LYRICS = {
    1: [
        "Just like the sweet rain of a quite night,\nCome, come in secret,\nO my Wanderer of Neverland.",
        "O my dearest Hidden One,\nCome and cover my heart and soul.",
        "Sun, moon or starts somehow lost meaning to me.\nNo treasure I want, but Thee.",
        "When all are asleep, O Dear\nTake away my slumber.\nAnd be my guest in my solitude,\nComing as inspirations in my soul.",
        "And deny me not Your answers\nfor every drop of my tears.",
        "Just like the sweet rain of a quite night,\ncome in secret and cover my heart and soul.\nO my Wanderer of Neverland.",
    ],
    2: [
        "I have made You the polar star of my existence; never again can I lose my way in the voyage of life.",
        "Wherever I go, You are always there to shower Your beneficence all around me. Your face is ever present before my mind's eyes.",
        "If I lose sight of You even for a moment, I almost lose my mind.",
        "Whenever my heart is about to go astray, just a glance of You makes it feel ashamed of itself.",
    ],
    3: [
        "Oh to what enchanted lands\nmy soul wanders\never and forever!",
        "(from its separation in pre-eternity)\nthe tune in which the wind laments,\nin that tune grieves my soul",
        "the path which crossing every land\nfades away into the oblivion,\nthis thirsty soul wishes to travel\nupon that path to what great unknown!",
        "Oh to what enchanted lands\nmy soul wanders\never and forever!",
    ],
    4: [
        "Stream of divine bliss is flowing in all planes of existence.\nDay and night ceaseless nectar of pure joy\nspills over to the infinite cosmos.",
        "The sun and the moon drink in their hands full,\nBeaming with never diminishing light in their sublime subsistence.",
        "Ever filled is this manifestation with rays of light and life,\nStream of divine bliss flowing in all, for all.",
        "Why are you sitting there alone\nall selfishly self-absorbed, miserable?\nThese illusions of suffering are vanity of vanities,\nTo look beyond them, expand you Heart,\nFill your empty cup of life from the fountain of love.",
        "Behold, the stream of divine joy\nis ever flowing in the world.",
    ],
    5: [
        "If the doors of my Heart\nis ever found shut\nMay You O Lord,\nbreak all doors, and\nEnter my soul's sanctuary,\nplease never go away",
        "If these strings of my Heart\never cease to sing Your beloved Name\nstill then with Your infinite grace\nplease wait for me, never o never\nmay You go away",
        "If I ever remain unconscious,\nheedless to Your call\nmay Your thundering call\nawaken my core of being\nplease never go away O Lord",
        "If I ever invite anyone\nto the Seat reserved for You\nO my King of the Momentous Day\nForgiving me ever,\nplease never go away",
    ],
    6: [
        "May all my love flow towards You alone\nO Lord, may they all ascend towards You.",
        "May all my deep aspirations\nReach Your divine audience, O Lord.",
        "Wheresoever my mind may wander at any moment,\nMay it respond to Your divine call in every instant.",
        "With Your divine attraction\nMay all my shackles break away, O My Lord",
        "May all my love flow towards You alone\nO Lord, may they all ascend towards You.",
        "This beggar's bowl now on the outside\nSilently may it become all empty.\nWith Your precious gift O Lord,\nSecretly may the heart within become all full.",
        "O My Intimate Friend, O the Innermost One,\nIn this life everything that is beautiful,\nMay they all begin to sing\nWith Your divine symphony O Lord.",
        "May all my love flow towards You alone\nO Lord, may they all ascend towards You.",
    ],
    7: [
        "Hoping for precious treasures immeasurable\nI've dived into the Infinite Ocean of Immense Beauty.\nTired of wandering on this broken boat of mine\nI shall not fare any longer, from this land or another",
        "To cease my aimless meandering amidst waves\nMay the blessed time arrive now,\nFor I long to drown in the Sea of Divine Nectar\nand wish to die to pass into immortality",
        "The song that cannot be heard with ears\nTo that enchanting land where it plays unceasingly,\nI shall reach at it's audience hall\nwith the instrument of my soul",
        "Biding farewell with overflowing eyes\nI shall compose the song of life.\nI shall dedicate this instrument fallen silent\nat the Feet of the Great Silence.",
    ],
    8: [
        "The truth\nthat You desire me,\nthat You long for me\nin the heart of my heart\n- this intimate secret now I know.\nWhy You make me cry,\n- this intimate secret now I know.",
        "In this act of light and shadow\nwhy You play hide and seek\nin the heart of my heart\n- this intimate secret now I know.",
        "All day amidst myriads actions,\nin infinite disguises\nYou keep beckoning me\nwhy so - this intimate secret now I know.",
        "After all the transactions are finished,\nwhere You navigate this last boat away\n- this intimate secret now I know.",
        "The truth\nthat You desire me,\nin the heart of my heart\n- this intimate secret now I know.",
    ],
    9: [
        "I must give all, O Lord, give I must\nknow I this much -\nall my wealth, all my words - give I must\nthis gift of seeing,\nthis gift of hearing\nevery service of this hand,\nall my travels upon Your land\nI must give back, give I must",
        "all glorious mornings and evenings of life\nfrom this secret Heart of mine\ntowards You, O towards You\nagain and again shall they rise\nnow this instrument of mine\nis tuning it's strings,\nand at the end in Your\ndivine symphony it will play.\nall shall return, return they all must",
        "Your will becomes my joy and my sorrow.\nfirst bestowing upon me,\nYou make them truly Yours\nwhat I've received as mine\non a blessed moment -\nin sweet surrender giving them back\nthey shall again become gifts of mine\nsweet surrender, O all embracing surrender",
        "I must give all, O Lord, give I must\nknow I this much -\nall that is mine - give I must",
    ],
    10: [
        "Only to find You ever renew\nI keep losing You time and again\nO my precious treasure of love.",
        "You become Unseen\nOnly to show Your Glorious Self\nO precious Love of mine",
        "O Dear You are not veiled; You are my eternal one\nplunging into the currents of Your Divine manifestation\nO loving treasure of mine",
        "When I seek You, my heart trembles in apprehension\nWaves burst upon my adoration",
        "Having no end, You disguise as nothingness\nMy euphoria is washed away by the pain of separation\nO precious beloved of mine!",
    ],
    11: [
        "Alas! No one remembers You here O Beloved!\nsitting on the shore of this blissful ocean\nthey only choose to listen\nto the noise of illusion",
        "Alone at this ocean\nI know neither how to swim, nor where is shore,\nfloating aimlessly day and night,\nI am almost drowning",
        "To whom can I go? Whom can I ask?\nAll will abandon me, all begone\nleaving me at the end\nat this clueless ocean of illusion",
        "Looking for true guide and friend of heart,\nI am now weeping\ndying from carrying my own baggage,\nthis weak heart of mine is quivering",
        "Alas! No one Remembers You here O Beloved!\nsitting on the shore of this blissful ocean\nthey only choose to create and listen\nto the noise of illusion",
    ],
    12: [
        "O Lord, I am yet\nto give my all to You\nMy shyness, fear, my ego\nmy anxiousness\nso many veils in so many disguises\nremain between my surrender and You",
        "Thus weeping I wander aimlessly,\nand I find You not\nThe pain in my heart remains\nthere as it is\nO Lord, I am yet to give\nmy all to You",
        "What little I have,\nI am so occupied with them\nMy happiness and sorrow circles\naround them\nIf I may receive You\n- O the Most Precious One,\nin exchange of them\nthen why can't I give them all?",
        "Whatever I have in this world,\nI shall give away to You\nand in return I shall receive You\nO Lord!\nAh! What a bargain~\nAh! What an exchange!",
    ],
    13: [
        "Innumerable many are my imperfect desires,\nby not fulfilling them, by not answering them, You save me.\nThis Majestic Mercy is a constant treasure of my life.",
        "Without asking, without me deserving You've gifted me this sky, light, body, heart and soul.\nDay by day You're making me eligible for these great gifts of Yours,\nSaving me from the delusions of many.",
        "Sometimes I miss and sometimes I proceed on Your path,\nBut cruelly You hide Yourself from me.",
        "I know, that is Your mystery of mercy,\nYou turn me away only to call back to You\nYou are making me worthy of the ultimate rendezvous\nwhile saving me from the illusions of imperfect desires.",
    ],
    14: [
        "May the Divine Throne encompassing the heaven and earth\nbe placed within my heart of heart.",
        "The starry nights, the glorious sun,\nall the enchanting scenes of nights and days\nand all of your celestial messages\nbe placed within my heart.",
        "May all the tunes of the earthly harp\nbe filled within this heart and soul",
        "All the ecstasy of pain and happiness\ntouches of flowers and stormy weathers\nof this human existence -\nMay Your Hand of compassion and generosity\nbrings into my heart of heart.",
    ],
    15: [
        "Beyond vision is You, yet made visible in all\nAt the end of my night vigils -\nIn fleeing moments of life, even though I may lose You,\nYou never lose me, my constant companion are You\nSeeking You never ends\nIn my holy visions\nmay You appear again and again",
        "Your divine bliss traveling from far away galaxies\nTransform my pains into sweet ecstasies\nMaking my eyes overflow with tears of joy\nWith ever renewed tunes You fill my ears\nTransferring melodies from Yours to my heart\nsinging there forever and ever!",
    ],
    16: [
        "In Your Infinite Vastness, O Beloved, the further I approach with all my heart and soul,\nThere is no more sadness, no more death, there is no separation anymore.",
        "The moment I turn away from You unto my small self,\nOnly then death takes the form of death, suffering becomes a trap.",
        "O the Most Complete, the Most Wholesome,\nAt Your Feet is available all;\nSelfishly deluding them as mine,\nThis immature self laments day and night.",
        "When You are the Center of my life\nAll my self-pity, the weight of this world\nvanishes in the blink of an eye.",
    ],
    17: [
        "Time & again\nYou've kept the door closed to me, O Beloved\nFor perhaps,\nneither the flowers of devotion has bloomed,\nnor the night of sorrow has ended\nnor all the veils of separation have dissolved yet",
        "In agony my heart asks:\nOn what golden moment shall You grace this life\nwith Your beauteous Divine Presence?\nO Lord, O Beloved Lord,\nwhen shall You beckon this all of mine\nto Your Divine Embrace?",
    ],
    18: [
        "Now O Lord,\nReceive and embrace me in You\nThis time, leave me no more,\nSteal my heart and dwell therein",
        "The days spent without Your remembrance\nI wish them no more,\nIn dust let them fall away\nNow in Your Light Eternal\nmay I stay awakened\nforever and ever",
        "In what illusions\nhave I roamed aimlessly\nIn so many roads and valleys\nNow come!\nWhisper Your sacred words\nwithin my heart of heart",
        "So much impurity, so much hypocrisy\nare still there in the folds of my mind -\nPlease don't deny me for the sake of them,\nbut burn them all\nwith Your fierce fire of purity.",
    ],
    19: [
        "Carrying from my fear to Your fearlessness\nGrant me a new birth, O Lord!",
        "From poverty to the unending abundance\nFrom doubt to the abode of truth\nFrom lifelessness to a fresh life\nGrant me a new birth, O Lord!",
        "From my will O Lord to Yours\nWithin Your Divine Will.\nFrom my selfishness O Lord\nTowards Your blessed purposes",
        "From many to the embrace of One\nFrom pain and pleasure to the cradle of peace\nFrom my lesser self to Your Infinite Self\nGrant me a new birth O Lord!",
    ],
}

def count_words(blocks):
    total = 0
    for b in blocks:
        if b.get('text'):
            total += len([w for w in re.split(r'\s+', b['text'].strip()) if w])
        if b.get('lines'):
            for ln in b['lines']:
                total += len([w for w in re.split(r'\s+', ln.strip()) if w])
        if b.get('items') and b['kind'] == 'faq':
            for it in b['items']:
                total += len([w for w in re.split(r'\s+', it['q'].strip()) if w])
                total += len([w for w in re.split(r'\s+', it['a'].strip()) if w])
    return total

for path in ['book_data.json', 'app/src/book_data.json']:
    data = json.load(open(path, encoding='utf-8'))
    for ch in data['chapters']:
        num = ch.get('number')
        if ch.get('kind') == 'song' and num in EN_LYRICS:
            # Remove any previously inserted English lyric section so script is idempotent
            cleaned = []
            skip_en = False
            for b in ch['blocks']:
                if b.get('kind') == 'label' and b.get('text') == 'English Translation · ইংরেজি ভাবানুবাদ':
                    skip_en = True
                    continue
                if skip_en and b.get('kind') == 'roman':
                    continue
                skip_en = False
                cleaned.append(b)

            # Insert right before টীকা label or source block
            insert_at = next(
                (i for i, b in enumerate(cleaned) if (b.get('kind') == 'label' and 'টীকা' in b.get('text', '')) or b.get('kind') == 'source'),
                len(cleaned),
            )
            new_blocks = [{'kind': 'label', 'text': 'English Translation · ইংরেজি ভাবানুবাদ'}]
            for stanza in EN_LYRICS[num]:
                new_blocks.append({'kind': 'roman', 'lines': stanza.split('\n')})

            cleaned[insert_at:insert_at] = new_blocks
            ch['blocks'] = cleaned
            ch['wordCount'] = count_words(cleaned)
            ch['readTimeMinutes'] = max(1, round(ch['wordCount'] / 180))

    data['totalWords'] = sum(c.get('wordCount', 0) for c in data['chapters'])
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f'Updated {path}: totalWords={data["totalWords"]}')
