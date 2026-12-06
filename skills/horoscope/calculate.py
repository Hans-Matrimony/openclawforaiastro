#!/usr/bin/env python3
"""
Vedic Daily Horoscope Engine
Uses Swiss Ephemeris (pyswisseph) for authentic planetary calculations
Generates daily horoscope predictions in English and Hinglish
"""

import sys
import os
import json
import re
import argparse
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional

# Add parent directory to path to import kundli calculator
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
KUNDLI_DIR = os.path.join(SCRIPT_DIR, '..', 'kundli')
sys.path.insert(0, KUNDLI_DIR)

# Import existing Kundli calculator (uses pyswisseph)
try:
    # A scheduler can itself be imported as `calculate`; load by path to avoid
    # resolving this horoscope module as the kundli calculator.
    import importlib.util
    spec = importlib.util.spec_from_file_location("kundli_calculator", os.path.join(KUNDLI_DIR, "calculate.py"))
    kundli = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(kundli)
    calculate_kundli = kundli.calculate_kundli
    _PYSWISSEPH_AVAILABLE = kundli._PYSWISSEPH_AVAILABLE
    if _PYSWISSEPH_AVAILABLE:
        import swisseph as swe
except ImportError as e:
    print(f"Warning: Could not import full kundli calculator: {e}", file=sys.stderr)
    print(f"Attempting basic import...", file=sys.stderr)
    try:
        # Try basic imports only
        sys.path.insert(0, KUNDLI_DIR)
        import swisseph as swe
        _PYSWISSEPH_AVAILABLE = True
        calculate_kundli = None  # Will use fallback
    except ImportError:
        _PYSWISSEPH_AVAILABLE = False
        calculate_kundli = None

from vimshottari import current_period
from reading_provider import configured_profile
from daily_localization import LANGUAGES

# Load Vedic rules
RULES_FILE = os.path.join(SCRIPT_DIR, 'vedic_rules.json')


def load_rules():
    """Load Vedic astrology rules from JSON file."""
    try:
        with open(RULES_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError) as error:
        raise ValueError("Daily interpretation rules are unavailable") from error


# Sign to index mapping
SIGN_TO_INDEX = {
    "Aries": 0, "Taurus": 1, "Gemini": 2, "Cancer": 3, "Leo": 4, "Virgo": 5,
    "Libra": 6, "Scorpio": 7, "Sagittarius": 8, "Capricorn": 9, "Aquarius": 10, "Pisces": 11
}

# Hindi sign names
HINDI_RASHI = {
    "Aries": "Mesh", "Taurus": "Vrishabh", "Gemini": "Mithun", "Cancer": "Kark",
    "Leo": "Singh", "Virgo": "Kanya", "Libra": "Tula", "Scorpio": "Vrishchik",
    "Sagittarius": "Dhanu", "Capricorn": "Makar", "Aquarius": "Kumbh", "Pisces": "Meen"
}


def get_house_from_sign(transit_sign: str, birth_sign: str) -> int:
    """Calculate which house a transit is from birth Moon sign (Whole Sign)."""
    if not isinstance(transit_sign, str) or transit_sign not in SIGN_TO_INDEX or not isinstance(birth_sign, str) or birth_sign not in SIGN_TO_INDEX:
        raise ValueError("Unknown transit or birth Moon sign")
    t_idx = SIGN_TO_INDEX[transit_sign]
    b_idx = SIGN_TO_INDEX[birth_sign]
    house = ((t_idx - b_idx) % 12) + 1
    return house


def get_current_moon_sign(as_of_utc=None) -> tuple:
    """
    Get current Moon position using pyswisseph.
    Returns: (sign_name, degree_in_sign, nakshatra)
    """
    if not _PYSWISSEPH_AVAILABLE:
        return None, 0, None

    try:
        # Current UTC time
        now = as_of_utc or datetime.now(timezone.utc).replace(tzinfo=None)
        hour_fractional = now.hour + now.minute/60.0 + now.second/3600.0

        # Set ephemeris path
        ephe_path = os.path.join(SCRIPT_DIR, 'ephe')
        swe.set_ephe_path(ephe_path)

        # Calculate Julian Day
        jd = swe.julday(now.year, now.month, now.day, hour_fractional)

        # Get Moon position
        xx, ret = swe.calc_ut(jd, 1)  # 1 = Moon
        tropical_degree = xx[0] % 360

        # Apply the explicitly configured process profile.
        swe.set_sid_mode(configured_profile().ayanamsa_code)
        ayanamsa = swe.get_ayanamsa_ut(jd)
        sidereal_degree = (tropical_degree - ayanamsa) % 360

        # Convert to sign
        sign_idx = int(sidereal_degree // 30)
        degree_in_sign = sidereal_degree % 30
        sign = list(SIGN_TO_INDEX.keys())[sign_idx]

        # Calculate Nakshatra
        nakshatra_idx = int(sidereal_degree // (360 / 27))
        nakshatras = [
            "Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra",
            "Punarvasu", "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni",
            "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha",
            "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta",
            "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"
        ]
        nakshatra = nakshatras[nakshatra_idx]

        return sign, degree_in_sign, nakshatra

    except Exception as e:
        print(f"Error calculating current Moon: {e}", file=sys.stderr)
        return None, 0, None


def get_current_dasha_info(birth_dt: datetime, as_of_utc=None) -> Dict:
    """Birth and evaluation datetimes must be UTC, without tzinfo."""
    if not _PYSWISSEPH_AVAILABLE:
        raise ValueError("Swiss Ephemeris is required for dasha calculation")
    hour = birth_dt.hour + birth_dt.minute / 60 + birth_dt.second / 3600
    jd = swe.julday(birth_dt.year, birth_dt.month, birth_dt.day, hour)
    profile = configured_profile()
    swe.set_sid_mode(profile.ayanamsa_code)
    moon, _ = swe.calc_ut(jd, swe.MOON)
    longitude = (moon[0] - swe.get_ayanamsa_ut(jd)) % 360
    return current_period(birth_dt, longitude,
                          as_of_utc or datetime.now(timezone.utc).replace(tzinfo=None), year_days=profile.year_days)


def detect_language(text: str) -> str:
    """
    Detect if user prefers English or Hinglish.
    Returns: 'english' or 'hinglish'
    """
    # Common Hindi/Hinglish words
    hindi_words = [
        'hai', 'hain', 'ho', 'kaise', 'kya', 'karo', 'karein', 'bhai', 'dost',
        'acha', 'accha', 'theek', 'hai', 'hoga', 'hogi', 'rahega', 'rahenga',
        'shaadi', 'kare', 'karte', 'karne', 'ka', 'ki', 'ke', 'mein', 'main',
        'tum', 'aap', 'hum', 'mera', 'teri', 'uski', 'hamari', 'kisi', 'kuch',
        'batao', 'batana', 'suno', 'sunna', 'dekhna', 'dekho', 'jana', 'jao',
        'ana', 'aao', 'rakhna', 'rakho', 'lena', 'lelo', 'dena', 'do',
        'paisa', 'paisa', 'rupaye', 'kaam', 'kaam', 'ghar', 'ghar'
    ]

    text_lower = text.lower()
    tokens = set(re.findall(r"[a-z]+", text_lower))
    hindi_count = len(tokens.intersection(hindi_words))

    # If more than 2 Hindi words detected, it's Hinglish
    if hindi_count >= 2:
        return 'hinglish'
    return 'english'


def generate_daily_horoscope(
    dob: str,
    tob: str,
    place: str,
    date: Optional[str] = None,
    language: Optional[str] = None,
    user_input: Optional[str] = None
) -> Dict:
    """
    Calculate a daily snapshot and separate local traditional interpretations.

    Args:
        dob: Date of birth
        tob: Time of birth
        place: Place of birth
        date: Date for horoscope (default: today)
        language: 'english' or 'hinglish' (auto-detected if not provided)
        user_input: User's recent message for language detection

    Returns:
        Dictionary with horoscope prediction
    """
    if user_input is not None and not isinstance(user_input, str):
        return {'error': 'Daily reading user message must be text'}
    # Auto-detect language if not provided
    if language in (None, 'auto') and user_input:
        language = detect_language(user_input)
    elif language in (None, 'auto'):
        language = 'english'

    # Calculate birth chart (uses pyswisseph)
    try:
        if language not in LANGUAGES:
            raise ValueError('Unsupported daily reading language')
        # Date-only requests use 12:00 UTC as an explicit, reproducible snapshot.
        # Without a date, evaluate the actual current UTC instant.
        as_of = (datetime.strptime(date, "%Y-%m-%d").replace(hour=12) if date
                 else datetime.now(timezone.utc).replace(tzinfo=None))
        if calculate_kundli is None:
            raise ValueError("Kundli calculator unavailable; cannot calculate a reliable birth chart")
        kundli_data = calculate_kundli(dob, tob, place)
        birth_moon_sign = kundli_data.get('moon_sign')
        birth_nakshatra = kundli_data.get('nakshatra')
        lagna = kundli_data.get('lagna')
        # A fallback chart must not be combined with Swiss transit/dasha values.
        if kundli_data.get('user_input', {}).get('ephemeris_used', '').startswith('jyotishganit'):
            raise ValueError("Swiss birth chart unavailable; refusing to mix calculation engines")

        if not birth_moon_sign:
            return {"error": "Could not calculate birth Moon sign. Please check birth details."}

        daily_mode = os.getenv('VEDASTRO_DAILY_ENABLED', '0')
        if daily_mode not in ('0', '1'):
            raise ValueError('Invalid native daily-reading configuration')
        if daily_mode == '1':
            from daily_provider import daily_evidence
            from daily_wording import render_daily
            evidence = daily_evidence(kundli_data, as_of_utc=as_of.replace(tzinfo=timezone.utc),
                                      reference_calculator=kundli.calculate_kundli_pyswisseph)
            moon = evidence['transits']['Moon']
            natal_moon = evidence['natal']['planets']['Moon']['sign']
            phase = evidence['current_period']
            # Keep scheduler/result field compatibility; native mode supplies no
            # invented lucky factors or unreviewed legacy prediction prose.
            return {
                'date': evidence['as_of_utc'][:10], 'calculated_at_utc': evidence['as_of_utc'].replace('+00:00', 'Z'),
                'birth_moon_sign': natal_moon, 'birth_moon_sign_hindi': HINDI_RASHI[natal_moon],
                'birth_nakshatra': birth_nakshatra, 'lagna': evidence['natal']['ascendant']['sign'],
                'transit_moon_sign': moon['sign'], 'transit_moon_house': moon['house_from_natal_moon'],
                'transit_nakshatra': moon['nakshatra'], 'current_dasha': phase['mahadasha'],
                'language': language, 'prediction': render_daily(evidence, language),
                'lucky_color': '', 'lucky_numbers': [], 'lucky_day': '',
                'accuracy': 'Calculated coordinates independently checked; traditional interpretations are not event guarantees',
                'calculation_method': f"VedAstro.Library, {evidence['native_settings']['ayanamsa'].title()}, true nodes, Vimshottari {evidence['native_settings']['dasha_year_days']:g}-day year",
                'interpretation_source': 'reviewed_native_daily_facts_with_general_house_themes',
                'interpretation_scope': 'traditional_indicators_not_verified_event_outcomes',
                'transit_house_reference': 'natal_moon_whole_sign', 'evidence': evidence,
            }

        if language not in ('english', 'hinglish'):
            raise ValueError('Regional daily readings require the calculated evidence provider')
        rules = load_rules()
        if not isinstance(rules, dict) or not isinstance(rules.get('moon_transit_effects'), dict):
            raise ValueError('Daily interpretation rules are invalid')

        # Get current Moon transit
        transit_moon_sign, transit_degree, transit_nakshatra = get_current_moon_sign(as_of)

        if not transit_moon_sign:
            return {"error": "Could not calculate current Moon position. pyswisseph required."}

        # Calculate transit house from birth Moon
        transit_house = get_house_from_sign(transit_moon_sign, birth_moon_sign)

        # Get Moon transit effect
        moon_key = f"house_{transit_house}"
        moon_effect = rules.get("moon_transit_effects", {}).get(moon_key, {})
        if not isinstance(moon_effect, dict) or not isinstance(moon_effect.get(language), str) or not moon_effect[language].strip():
            raise ValueError('Daily interpretation for the calculated Moon house is unavailable')

        # Get Nakshatra effect
        nakshatra_info = rules.get("nakshatra_effects", {}).get(transit_nakshatra, {})

        # Get Dasha effect (basic)
        from datetime import datetime as dt
        birth_dt = dt.combine(parse_date_local(dob), parse_time_local(tob))
        offset = kundli_data['user_input']['timezone_offset']
        birth_utc = birth_dt - timedelta(hours=offset)
        dasha_info = get_current_dasha_info(birth_utc, as_of)
        dasha_effect = rules.get("dasha_effects", {}).get(dasha_info.get("mahadasha", ""), {})

        # Get lucky factors
        lucky_colors = rules.get("lucky_factors", {}).get("colors", {}).get(birth_moon_sign, "White")
        lucky_numbers = rules.get("lucky_factors", {}).get("numbers", {}).get(birth_moon_sign, [1])
        lucky_day = rules.get("lucky_factors", {}).get("days", {}).get(birth_moon_sign, "Monday")

        # Generate prediction based on language
        if language == 'hinglish':
            prediction = moon_effect.get("hinglish", moon_effect.get("english", ""))

            # Add Nakshatra influence in Hinglish
            if nakshatra_info:
                prediction += f"\n\nAaj ki Nakshatra {transit_nakshatra} hai - {nakshatra_info.get('theme', '')}. "
                if nakshatra_info.get("favorable"):
                    prediction += f"Favorable hai: {nakshatra_info['favorable']}. "

            # Add Dasha influence in Hinglish
            if dasha_effect and dasha_effect.get("hinglish"):
                prediction += f"\n\n{dasha_effect['hinglish']}"
        else:
            prediction = moon_effect.get("english", "")

            # Add Nakshatra influence
            if nakshatra_info:
                prediction += f"\n\nToday's Nakshatra is {transit_nakshatra} - associated with {nakshatra_info.get('theme', '')}. "
                if nakshatra_info.get("favorable"):
                    prediction += f"Favorable for: {nakshatra_info['favorable']}. "

            # Add Dasha influence
            if dasha_effect and dasha_effect.get("english"):
                prediction += f"\n\n{dasha_effect['english']}"

        # Prepare output
        hindi_sign = HINDI_RASHI.get(birth_moon_sign, birth_moon_sign)

        result = {
            "date": as_of.strftime("%Y-%m-%d"),
            "calculated_at_utc": as_of.isoformat() + "Z",
            "birth_moon_sign": birth_moon_sign,
            "birth_moon_sign_hindi": hindi_sign,
            "birth_nakshatra": birth_nakshatra,
            "lagna": lagna,
            "transit_moon_sign": transit_moon_sign,
            "transit_moon_house": transit_house,
            "transit_nakshatra": transit_nakshatra,
            "current_dasha": dasha_info.get("mahadasha"),
            "language": language,
            "prediction": prediction,
            "lucky_color": lucky_colors,
            "lucky_numbers": lucky_numbers,
            "lucky_day": lucky_day,
            "accuracy": "Depends on birth input precision and calculation conventions",
            "calculation_method": f"pyswisseph, {configured_profile().ayanamsa.title()}, Vimshottari {configured_profile().year_days:g}-day year"
        }
        result['interpretation_source'] = 'local_daily_rules'
        result['interpretation_scope'] = 'traditional_themes_not_verified_event_outcomes'
        result['transit_house_reference'] = 'natal_moon_whole_sign'
        result['lucky_factors_source'] = 'local_traditional_lookup_not_event_evidence'

        return result

    except Exception as e:
        import traceback
        return {
            "error": str(e),
            "traceback": traceback.format_exc()
        }


def parse_date_local(dob_str: str):
    """Parse date string locally (avoid import issues)."""
    from datetime import datetime as dt
    dob_str = dob_str.strip()

    formats = [
        "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d %B %Y", "%d %b %Y",
        "%B %d, %Y", "%B %d %Y", "%b %d, %Y", "%d-%B-%Y", "%Y/%m/%d"
    ]

    for fmt in formats:
        try:
            return dt.strptime(dob_str, fmt).date()
        except ValueError:
            continue

    raise ValueError(f"Unable to parse date '{dob_str}'")


def parse_time_local(tob_str: str):
    """Parse time string locally (avoid import issues)."""
    from datetime import datetime as dt
    tob_str = tob_str.strip()

    if tob_str in ["12", "12.00"]:
        raise ValueError(
            f"Ambiguous time '{tob_str}'. Could be noon (12:00 PM) or midnight (12:00 AM). "
            f"Please specify AM/PM or use 24-hour format."
        )

    for fmt in ["%I:%M %p", "%I:%M%p", "%I:%M:%S %p", "%I:%M:%S%p", "%I %p", "%I%p"]:
        try:
            return dt.strptime(tob_str, fmt).time()
        except ValueError:
            continue

    for fmt in ["%H:%M", "%H:%M:%S", "%H"]:
        try:
            return dt.strptime(tob_str, fmt).time()
        except ValueError:
            continue

    raise ValueError(f"Unable to parse time '{tob_str}'")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description='Vedic Daily Horoscope Snapshot')
    parser.add_argument('--dob', required=True, help='Date of Birth (YYYY-MM-DD, DD Month YYYY, etc.)')
    parser.add_argument('--tob', required=True, help='Time of Birth (HH:MM or HH:MM AM/PM)')
    parser.add_argument('--place', required=True, help='Place of Birth')
    parser.add_argument('--date', help='Date for horoscope (YYYY-MM-DD, default: today)')
    parser.add_argument('--language', choices=[*LANGUAGES, 'auto'], default='auto',
                        help='Output language (default: auto-detect)')
    parser.add_argument('--user-input', help='User message for language detection')

    args = parser.parse_args()

    try:
        result = generate_daily_horoscope(
            dob=args.dob,
            tob=args.tob,
            place=args.place,
            date=args.date,
            language=args.language if args.language != 'auto' else None,
            user_input=args.user_input
        )

        print(json.dumps(result, indent=2, ensure_ascii=False))
        if "error" in result:
            sys.exit(1)

    except Exception as e:
        import traceback
        error_info = {
            "status": "error",
            "message": str(e),
            "traceback": traceback.format_exc()
        }
        print(json.dumps(error_info, indent=2))
        sys.exit(1)
