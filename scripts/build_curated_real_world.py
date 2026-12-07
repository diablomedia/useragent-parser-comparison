#!/usr/bin/env python3
"""Select unambiguous, UA-declared facts from the 2026 top-agent lists.

This is an authoring tool. The checked-in JSON is the fixed accuracy fixture;
regeneration must be reviewed before changing expected results.
"""

from __future__ import annotations

import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'tests/curated/real-world-2026.json'

PREFIX = r'Mozilla/5\.0 \(([^)]+)\) '
WEBKIT = r'AppleWebKit/[\d.]+ \(KHTML, like Gecko\) '
CHROME = r'Chrome/([\d.]+) (?:Mobile )?Safari/[\d.]+'
CHROME_ENGINE = r'Chrome/[\d.]+ (?:Mobile )?Safari/[\d.]+'
MOBILE_SAFARI = r'Mobile/[\w]+ Safari/[\d.]+'

# Full matches exclude embedded browsers, crawlers and UAs with extra app tokens.
# Version assertions below come from the named browser's token, not Chrome's
# engine token inside Edge or Samsung Internet.
RULES = {
    'android_chrome': (PREFIX + WEBKIT + CHROME, 30),
    'android_samsung': (PREFIX + WEBKIT + r'SamsungBrowser/([\d.]+) ' + CHROME_ENGINE, 3),
    'android_facebook': (PREFIX + WEBKIT + r'Version/4\.0 Chrome/[\d.]+ Mobile Safari/[\d.]+ \[FB_IAB/FB4A;FBAV/([\d.]+);IABMV/\d+;\]', 55),
    'android_edge': (PREFIX + WEBKIT + CHROME_ENGINE + r' EdgA/([\d.]+)', 3),
    'android_opera': (PREFIX + WEBKIT + CHROME_ENGINE + r' OPR/([\d.]+)', 3),
    'iphone_safari': (PREFIX + WEBKIT + r'Version/([\d.]+) ' + MOBILE_SAFARI, 30),
    'iphone_chrome': (PREFIX + WEBKIT + r'CriOS/([\d.]+) ' + MOBILE_SAFARI, 32),
    'iphone_firefox': (PREFIX + WEBKIT + r'FxiOS/([\d.]+) ' + MOBILE_SAFARI, 14),
    'iphone_edge': (PREFIX + WEBKIT + r'EdgiOS/([\d.]+) Version/[\d.]+ ' + MOBILE_SAFARI, 20),
    'iphone_facebook': (PREFIX + WEBKIT + MOBILE_SAFARI + r' \[FBAN/FBIOS;FBAV/([\d.]+);[^\]]+\]', 25),
    'iphone_google': (PREFIX + WEBKIT + r'GSA/([\d.]+) ' + MOBILE_SAFARI, 30),
    'iphone_duckduckgo': (PREFIX + WEBKIT + r'Version/[\d.]+ ' + MOBILE_SAFARI + r' Ddg/([\d.]+)', 15),
    'iphone_instagram': (PREFIX + WEBKIT + r'Mobile/[\w]+ Instagram ([\d.]+) \([^)]+\) Safari/[\d.]+', 22),
    'iphone_yandex': (PREFIX + WEBKIT + r'Version/[\d.]+ YaBrowser/([\d.]+) SA/\d+ ' + MOBILE_SAFARI, 3),
    'iphone_brave': (PREFIX + WEBKIT + r'Brave/([\d.]+) ' + MOBILE_SAFARI, 2),
    'ipad_safari': (PREFIX + WEBKIT + r'Version/([\d.]+) ' + MOBILE_SAFARI, 10),
    'ipad_chrome': (PREFIX + WEBKIT + r'CriOS/([\d.]+) ' + MOBILE_SAFARI, 10),
    'windows_chrome': (PREFIX + WEBKIT + CHROME, 20),
    'windows_edge': (PREFIX + WEBKIT + CHROME_ENGINE + r' Edg/([\d.]+)', 20),
    'windows_firefox': (PREFIX + r'Gecko/[\d.]+ Firefox/([\d.]+)', 20),
    'windows_opera': (PREFIX + WEBKIT + CHROME_ENGINE + r' OPR/([\d.]+)', 18),
    'mac_chrome': (PREFIX + WEBKIT + CHROME, 14),
    'mac_safari': (PREFIX + WEBKIT + r'Version/([\d.]+) Safari/[\d.]+', 14),
    'linux_chrome': (PREFIX + WEBKIT + CHROME, 7),
    'cros_chrome': (PREFIX + WEBKIT + CHROME, 7),
}


def classify(ua: str) -> tuple[str, dict] | None:
    for family, (pattern, _) in RULES.items():
        match = re.fullmatch(pattern, ua)
        if not match:
            continue
        platform, browser = family.split('_', 1)
        context = match.group(1)
        if platform == 'android':
            version = re.search(r'(?:^|; )Android (\d+(?:\.\d+)*)(?:;|$)', context)
            if not version or not context.startswith('Linux; '):
                continue
            android_version = version.group(1)
            platform_data = {'name': 'android', 'version': android_version if '.' in android_version else android_version + '.0'}
            parts = context.split('; ', 2)
            model = re.sub(r' Build/.*$', '', parts[2]) if len(parts) > 2 else ''
            if model.startswith('Pixel 2') and int(android_version.split('.')[0]) > 11:
                continue
            name = None
            brand = None
            device_type = None
            if model.startswith('SM-') or model.startswith('SAMSUNG SM-'):
                brand, device_type = 'samsung', 'mobile phone'
            elif model.startswith('Pixel '):
                name, brand, device_type = model, 'google', 'mobile phone'
            elif model.lower().startswith(('moto g', 'moto edge')):
                name, brand, device_type = model, 'motorola', 'mobile phone'
            device = {'name': name, 'brand': brand, 'type': device_type,
                      'ismobile': True if 'Mobile Safari/' in ua else None}
        elif platform in ('iphone', 'ipad'):
            prefix = 'iPhone; CPU iPhone OS ' if platform == 'iphone' else 'iPad; CPU OS '
            version = re.fullmatch(re.escape(prefix) + r'(\d+(?:_\d+)*) like Mac OS X', context)
            if not version:
                continue
            os_version = version.group(1).replace('_', '.')
            platform_data = {'name': 'ipados' if platform == 'ipad' and int(os_version.split('.')[0]) >= 13 else 'ios',
                             'version': os_version}
            safari_version = re.search(r'\bVersion/(\d+)', ua)
            if safari_version and int(safari_version.group(1)) >= 26 > int(os_version.split('.')[0]):
                # These combinations contradict the OS token even when another
                # iOS browser app supplies its own separate version token.
                continue
            if browser == 'safari' and match.group(2).split('.')[0] != platform_data['version'].split('.')[0]:
                # The 2026 lists include implausible Safari 26/27 on iOS 18 UAs.
                continue
            device = {'name': platform, 'brand': 'apple',
                      'type': 'mobile phone' if platform == 'iphone' else 'tablet',
                      'ismobile': True}
            if browser in ('facebook', 'instagram'):
                # These suffixes carry a hardware model code. A generic iPhone
                # name would incorrectly penalize a more precise parser.
                device['name'] = None
        elif platform == 'windows':
            version = re.match(r'Windows NT (\d+\.\d+)(?:;|$)', context)
            if not version or version.group(1) == '11.0':
                continue
            platform_data = {'name': 'windows', 'version': version.group(1)}
            device = {'name': None, 'brand': None, 'type': 'desktop', 'ismobile': False}
        elif platform == 'mac':
            if not re.fullmatch(r'Macintosh; Intel Mac OS X \d+(?:_\d+)*', context):
                continue
            # macOS UAs often freeze the OS version, so do not assert it.
            platform_data = {'name': 'macos', 'version': None}
            device = {'name': 'macintosh', 'brand': 'apple', 'type': 'desktop', 'ismobile': False}
        elif platform == 'linux':
            if not re.fullmatch(r'X11; Linux (?:x86_64|i686)', context):
                continue
            platform_data = {'name': 'linux', 'version': None}
            device = {'name': None, 'brand': None, 'type': 'desktop', 'ismobile': False}
        else:
            if not re.fullmatch(r'X11; CrOS [\w_]+ [\d.]+', context):
                continue
            platform_data = {'name': 'chrome os', 'version': None}
            device = {'name': None, 'brand': None, 'type': 'desktop', 'ismobile': False}

        name = {'samsung': 'samsung browser', 'facebook': 'facebook app',
                'google': 'google app', 'instagram': 'instagram app',
                'yandex': 'yandex browser'}.get(browser, browser)
        browser_version = None if browser == 'brave' else match.group(2)
        return family, {
            'browser': {'name': name, 'version': browser_version},
            'platform': platform_data,
            'device': device,
        }
    return None


def device_token(ua: str, family: str) -> str:
    if family.startswith('android_'):
        context = re.match(PREFIX, ua).group(1)
        parts = context.split('; ', 2)
        return re.sub(r' Build/.*$', '', parts[2]) if len(parts) > 2 else ''
    if family == 'iphone_facebook':
        match = re.search(r'FBDV/([^;\]]+)', ua)
        return match.group(1) if match else 'iPhone'
    if family == 'iphone_instagram':
        match = re.search(r'Instagram [\d.]+ \((iPhone[^;]+);', ua)
        return match.group(1) if match else 'iPhone'
    return family.split('_')[0]


def read_agents(path: Path) -> list[str]:
    lines = path.read_text().splitlines()
    if lines and lines[0].strip().lower() == 'useragent':
        return [row[0].strip() for row in csv.reader(lines[1:]) if row and row[0].strip()]
    return [line.strip() for line in lines if line.strip()]


def select() -> list[dict]:
    sources: dict[str, set[str]] = defaultdict(set)
    for path in sorted((ROOT / 'files').glob('top-1000-2026*.txt')):
        for ua in read_agents(path):
            sources[ua].add(path.name)

    families: dict[str, list[dict]] = defaultdict(list)
    for ua, files in sources.items():
        result = classify(ua)
        if result:
            family, expected = result
            families[family].append({'ua': ua, 'sources': sorted(files),
                                     'device_token': device_token(ua, family),
                                     'expected': expected})

    cases = []
    for family, (_, limit) in RULES.items():
        candidates = families[family]
        if len(candidates) < limit:
            raise ValueError(f'{family}: only {len(candidates)} candidates for {limit} places')
        # Favor explicit device brands, then spread selections across browser
        # majors, platform versions, and device identifiers.
        candidates.sort(key=lambda case: (
            case['expected']['device']['brand'] is None,
            -len(case['sources']), hashlib.sha256(case['ua'].encode()).hexdigest()
        ))
        chosen = []
        selected = set()
        model_counts = Counter()
        signature_counts = Counter()
        for signature_limit in (1, 2, 3, 5, 999):
            for case in candidates:
                ua = case['ua']
                if ua in selected:
                    continue
                token = case['device_token']
                model_limit = 3 if token == 'K' else 2
                if family.startswith('android_') and model_counts[token] >= model_limit:
                    continue
                if family in ('iphone_facebook', 'iphone_instagram') and model_counts[token] >= 3:
                    continue
                expected = case['expected']
                version = expected['browser']['version'] or ''
                signature = (version.split('.')[0], expected['platform']['version'] or '')
                if signature_counts[signature] >= signature_limit:
                    continue
                chosen.append(case)
                selected.add(ua)
                model_counts[token] += 1
                signature_counts[signature] += 1
                if len(chosen) == limit:
                    break
            if len(chosen) == limit:
                break
        if len(chosen) != limit:
            raise ValueError(f'{family}: selected only {len(chosen)} of {limit} diverse agents')
        cases.extend(chosen)
    return sorted(cases, key=lambda case: case['ua'])


def main() -> None:
    cases = select()
    OUTPUT.write_text(json.dumps({'description': '2026 real-world top-agent lists; assertions are limited to explicit UA tokens and unambiguous device families', 'cases': cases}, indent=2, ensure_ascii=False) + '\n')
    print(f'Wrote {len(cases)} cases to {OUTPUT}')


if __name__ == '__main__':
    main()
