"""Fixed regional wording for the same calculated daily facts; no text model."""

PLANETS = ('Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu')

# Lists retain both supporting and absent points. An absent binary point is
# never translated into an adverse event, a probability or a promised result.
COPY = {
    'hindi': {
        'planets': 'सूर्य चंद्र मंगल बुध गुरु शुक्र शनि राहु केतु',
        'lead': '{date} के गोचर में {count}/7 ग्रहों के कक्षा बिंदु सहायक हैं।',
        'points': 'सहायक बिंदु: {positive}। सहायक बिंदु नहीं मिला: {missing}।',
        'none': 'कोई नहीं',
        'moon': 'इस गणना में चंद्रमा आपकी जन्म राशि से भाव {house} में हैं।',
        'vedha': '{planet} के लिए वेध: {blockers}, जन्म राशि से भाव {house} में।',
        'period': 'लंबी अवधि की {major}–{minor} दशा के संकेत: {ratings}।',
        'domains': ['परिवार', 'रिश्ते', 'पढ़ाई'],
        'ratings': {'Good': 'सहयोग', 'Bad': 'सावधानी', 'Neutral': 'तटस्थ'},
        'focus': 'आज जरूरी काम सहज गति से करें और फैसलों से पहले संबंधित बातें देख लें।',
    },
    'tamil': {
        'planets': 'சூரியன் சந்திரன் செவ்வாய் புதன் குரு சுக்கிரன் சனி ராகு கேது',
        'lead': '{date} கோச்சாரக் கணக்கில் {count}/7 கிரகங்களின் கக்ஷா புள்ளிகள் ஆதரவாக உள்ளன.',
        'points': 'ஆதரவான புள்ளி: {positive}. ஆதரவான புள்ளி இல்லை: {missing}.',
        'none': 'எதுவும் இல்லை',
        'moon': 'இந்தக் கணக்கில் சந்திரன் உங்கள் பிறப்பு ராசியிலிருந்து {house} ஆம் வீட்டில் இருக்கிறார்.',
        'vedha': '{planet} வேதை: {blockers}, பிறப்பு ராசியிலிருந்து {house} ஆம் வீட்டில்.',
        'period': 'நீண்டகால {major}–{minor} தசைக் குறிப்புகள்: {ratings}.',
        'domains': ['குடும்பம்', 'உறவுகள்', 'படிப்பு'],
        'ratings': {'Good': 'ஆதரவு', 'Bad': 'கவனம் தேவை', 'Neutral': 'நடுநிலை'},
        'focus': 'இன்று முக்கிய வேலைகளை நிதானமாகச் செய்யுங்கள்; முடிவுக்கு முன் தொடர்புடைய விவரங்களைப் பாருங்கள்.',
    },
    'telugu': {
        'planets': 'సూర్యుడు చంద్రుడు కుజుడు బుధుడు గురుడు శుక్రుడు శని రాహువు కేతువు',
        'lead': '{date} గోచార గణనలో {count}/7 గ్రహాల కక్ష్య పాయింట్లు అనుకూలంగా ఉన్నాయి.',
        'points': 'అనుకూల పాయింట్: {positive}. అనుకూల పాయింట్ లేదు: {missing}.',
        'none': 'ఏవీ లేవు',
        'moon': 'ఈ గణనలో చంద్రుడు మీ జన్మరాశి నుంచి {house}వ స్థానంలో ఉన్నారు.',
        'vedha': '{planet} వేధ: {blockers}, జన్మరాశి నుంచి {house}వ స్థానంలో.',
        'period': 'దీర్ఘకాల {major}–{minor} దశ సూచనలు: {ratings}.',
        'domains': ['కుటుంబం', 'సంబంధాలు', 'చదువు'],
        'ratings': {'Good': 'అనుకూలత', 'Bad': 'జాగ్రత్త అవసరం', 'Neutral': 'తటస్థం'},
        'focus': 'ఈరోజు ముఖ్యమైన పనులను నిదానంగా చేయండి; నిర్ణయానికి ముందు సంబంధిత వివరాలను చూసుకోండి.',
    },
    'punjabi': {
        'planets': 'ਸੂਰਜ ਚੰਦਰਮਾ ਮੰਗਲ ਬੁੱਧ ਗੁਰੂ ਸ਼ੁੱਕਰ ਸ਼ਨੀ ਰਾਹੂ ਕੇਤੂ',
        'lead': '{date} ਦੇ ਗੋਚਰ ਵਿੱਚ {count}/7 ਗ੍ਰਹਿਆਂ ਦੇ ਕਕਸ਼ਾ ਅੰਕ ਸਹਾਇਕ ਹਨ।',
        'points': 'ਸਹਾਇਕ ਅੰਕ: {positive}। ਸਹਾਇਕ ਅੰਕ ਨਹੀਂ ਮਿਲਿਆ: {missing}।',
        'none': 'ਕੋਈ ਨਹੀਂ',
        'moon': 'ਇਸ ਗਣਨਾ ਵਿੱਚ ਚੰਦਰਮਾ ਤੁਹਾਡੀ ਜਨਮ ਰਾਸ਼ੀ ਤੋਂ ਘਰ {house} ਵਿੱਚ ਹੈ।',
        'vedha': '{planet} ਲਈ ਵੇਧ: {blockers}, ਜਨਮ ਰਾਸ਼ੀ ਤੋਂ ਘਰ {house} ਵਿੱਚ।',
        'period': 'ਲੰਬੀ ਮਿਆਦ ਦੀ {major}–{minor} ਦਸ਼ਾ ਦੇ ਸੰਕੇਤ: {ratings}।',
        'domains': ['ਪਰਿਵਾਰ', 'ਰਿਸ਼ਤੇ', 'ਪੜ੍ਹਾਈ'],
        'ratings': {'Good': 'ਸਹਿਯੋਗ', 'Bad': 'ਸਾਵਧਾਨੀ', 'Neutral': 'ਨਿਰਪੱਖ'},
        'focus': 'ਅੱਜ ਜ਼ਰੂਰੀ ਕੰਮ ਸਹਿਜ ਰਫ਼ਤਾਰ ਨਾਲ ਕਰੋ ਅਤੇ ਫ਼ੈਸਲੇ ਤੋਂ ਪਹਿਲਾਂ ਸੰਬੰਧਿਤ ਗੱਲਾਂ ਵੇਖ ਲਵੋ।',
    },
    'urdu': {
        'planets': 'سورج چاند مریخ عطارد مشتری زہرہ زحل راہو کیتو',
        'lead': '{date} کے گوچر میں {count}/7 سیاروں کے ککشا پوائنٹس معاون ہیں۔',
        'points': 'معاون پوائنٹ: {positive}۔ معاون پوائنٹ نہیں ملا: {missing}۔',
        'none': 'کوئی نہیں',
        'moon': 'اس حساب میں چاند آپ کے پیدائشی برج سے گھر {house} میں ہے۔',
        'vedha': '{planet} کے لیے ویدھ: {blockers}، پیدائشی برج سے گھر {house} میں۔',
        'period': 'طویل مدتی {major}–{minor} دشا کے اشارے: {ratings}۔',
        'domains': ['خاندان', 'رشتے', 'تعلیم'],
        'ratings': {'Good': 'تعاون', 'Bad': 'احتیاط', 'Neutral': 'غیر جانب دار'},
        'focus': 'آج ضروری کام آرام سے کریں اور فیصلہ کرنے سے پہلے متعلقہ تفصیلات دیکھ لیں۔',
    },
    'tamilish': {
        'planets': 'Sooriyan Chandiran Sevvai Budhan Guru Sukkiran Sani Rahu Kethu',
        'lead': '{date} gochara kanakkil {count}/7 grahangalin kaksha pulligal aadharavaaga ullana.',
        'points': 'Aadharavaana pulli: {positive}. Aadharavaana pulli illai: {missing}.',
        'none': 'edhuvum illai',
        'moon': 'Indha kanakkil Chandiran ungal pirappu raasiyilirundhu {house}-aam veettil irukkiraar.',
        'vedha': '{planet} vedhai: {blockers}, pirappu raasiyilirundhu {house}-aam veettil.',
        'period': 'Neendakaala {major}-{minor} dasai kurippugal: {ratings}.',
        'domains': ['kudumbam', 'uravugal', 'padippu'],
        'ratings': {'Good': 'aadharavu', 'Bad': 'kavanam thevai', 'Neutral': 'nadunilai'},
        'focus': 'Indru mukkiya velaigalai nidhaanamaaga seiyungal; mudivukku mun vivarangalai paarungal.',
    },
    'telugish': {
        'planets': 'Suryudu Chandrudu Kujudu Budhudu Gurudu Sukrudu Sani Rahuvu Ketuvu',
        'lead': '{date} gochara gananalo {count}/7 grahala kaksha pointlu anukoolanga unnayi.',
        'points': 'Anukoola point: {positive}. Anukoola point ledu: {missing}.',
        'none': 'evi levu',
        'moon': 'Ee gananalo Chandrudu mee janmaraasi nunchi {house}-va sthaanamlo unnaru.',
        'vedha': '{planet} vedha: {blockers}, janmaraasi nunchi {house}-va sthaanamlo.',
        'period': 'Deerghakaala {major}-{minor} dasa soochanalu: {ratings}.',
        'domains': ['kutumbam', 'sambandhalu', 'chaduvu'],
        'ratings': {'Good': 'anukoolata', 'Bad': 'jagratha avasaram', 'Neutral': 'tatastham'},
        'focus': 'Ee roju mukhyamaina panulanu nidaananga cheyandi; nirnayaniki mundu vivaralanu choodandi.',
    },
    'punjabish': {
        'planets': 'Suraj Chandrama Mangal Budh Guru Shukar Shani Rahu Ketu',
        'lead': '{date} de gochar vich {count}/7 grahian de kaksha ank sahayak han.',
        'points': 'Sahayak ank: {positive}. Sahayak ank nahi milia: {missing}.',
        'none': 'koi nahi',
        'moon': 'Is ganana vich Chandrama tuhadi janam raashi ton ghar {house} vich hai.',
        'vedha': '{planet} layi vedha: {blockers}, janam raashi ton ghar {house} vich.',
        'period': 'Lambi muddat di {major}-{minor} dasha de sanket: {ratings}.',
        'domains': ['parivaar', 'rishte', 'parhai'],
        'ratings': {'Good': 'sahyog', 'Bad': 'saavdhaani', 'Neutral': 'nirpakh'},
        'focus': 'Ajj zaroori kamm sehaj raftaar naal karo ate faisle ton pehlan sambandhit gallan vekh lao.',
    },
    'urdish': {
        'planets': 'Suraj Chand Mirrikh Utarid Mushtari Zohra Zuhal Rahu Ketu',
        'lead': '{date} ke gochar mein {count}/7 sayyaron ke kaksha points madadgaar hain.',
        'points': 'Madadgaar point: {positive}. Madadgaar point nahi mila: {missing}.',
        'none': 'koi nahi',
        'moon': 'Is hisaab mein Chand aap ke paidaishi burj se ghar {house} mein hai.',
        'vedha': '{planet} ke liye vedh: {blockers}, paidaishi burj se ghar {house} mein.',
        'period': 'Lambi muddat ki {major}-{minor} dasha ke ishaare: {ratings}.',
        'domains': ['khandaan', 'rishte', 'taleem'],
        'ratings': {'Good': 'taawun', 'Bad': 'ehtiyaat', 'Neutral': 'ghair jaanibdaar'},
        'focus': 'Aaj zaroori kaam aaraam se karein aur faisle se pehle mutalliq tafseelaat dekh lein.',
    },
}

LANGUAGES = ('english', 'hinglish', *COPY)


def render_regional_daily(evidence, language):
    """Called only after the shared renderer has checked the evidence contract."""
    copy = COPY[language]
    names = dict(zip(PLANETS, copy['planets'].split(), strict=True))
    points = evidence['kakshas']
    positive = [names[name] for name in PLANETS if name in points and points[name]['kaksha_score'] == 1]
    missing = [names[name] for name in PLANETS if name in points and points[name]['kaksha_score'] == 0]
    lead = copy['lead'].format(date=evidence['as_of_utc'][:10], count=len(positive))
    lead += ' ' + copy['points'].format(positive=', '.join(positive) or copy['none'],
                                      missing=', '.join(missing) or copy['none'])
    moon = copy['moon'].format(house=evidence['transits']['Moon']['house_from_natal_moon'])
    if evidence['obstruction_evaluated']:
        for name, row in evidence['gochara_vedha']['planets'].items():
            if points[name]['kaksha_score'] == 1 and row['obstructed']:
                moon += ' ' + copy['vedha'].format(planet=names[name],
                    blockers=', '.join(names[p] for p in row['obstructing_planets']),
                    house=row['obstruction_house_from_natal_moon'])
    phase = evidence['current_period']
    ratings = evidence['timing_context']['period_ratings']
    period = copy['period'].format(major=names[phase['mahadasha']], minor=names[phase['antardasha']],
        ratings=', '.join(f'{label}: {copy["ratings"][ratings[domain]]}'
                          for label, domain in zip(copy['domains'], ('family', 'relationship', 'study'), strict=True)))
    return '\n\n'.join((lead, moon, period + ' ' + copy['focus']))
