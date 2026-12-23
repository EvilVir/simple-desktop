#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
"""Writes a pseudo-translation of a catalogue template: every message
about 40 % longer, its words lengthened by doubling vowels (and the last
letter where a word has too few), so it still wraps at its spaces.
Formats (%s, %d, %Id) and the plural forms stay as they are.

Usage: pseudoLocale.py <template.pot> <output.po>
"""
import re
import sys

FORMAT = re.compile(r'%(?:\d+\$)?I?[-+ #0]*\d*(?:\.\d+)?[sdiuxXfgc%]')
WORD = re.compile(r'[A-Za-z]+')
VOWELS = 'aeiouyAEIOUY'


def lengthen(word):
    wanted = round(len(word) * 1.5)
    letters = list(word)
    for index in range(len(letters) - 1, -1, -1):
        if len(''.join(letters)) >= wanted:
            break
        if letters[index] in VOWELS:
            letters[index] *= 2
    text = ''.join(letters)
    return text + text[-1] * max(0, wanted - len(text))


def pseudo(text):
    # Keep the formats and the escapes (\n, \") as they are.
    parts = re.split(r'(%s|\\.)' % FORMAT.pattern, text)
    return ''.join(part if FORMAT.fullmatch(part) or part.startswith('\\')
                   else WORD.sub(lambda match: lengthen(match.group()), part)
                   for part in parts)


def strings(lines, start):
    """The quoted string that starts at lines[start], and the next index."""
    value = lines[start][lines[start].index('"') + 1:-1]
    index = start + 1
    while index < len(lines) and lines[index].startswith('"'):
        value += lines[index][1:-1]
        index += 1
    return value, index


def main(template, output):
    lines = open(template, encoding='utf-8').read().splitlines()
    out = ['msgid ""', 'msgstr ""', '"Project-Id-Version: pseudo\\n"', '"Language: en_XA\\n"',
           '"MIME-Version: 1.0\\n"', '"Content-Type: text/plain; charset=UTF-8\\n"',
           '"Content-Transfer-Encoding: 8bit\\n"', '"Plural-Forms: nplurals=2; plural=(n != 1);\\n"', '']
    index = 0
    context = None
    while index < len(lines):
        line = lines[index]
        if line.startswith('msgctxt '):
            context, index = strings(lines, index)
            continue
        if not line.startswith('msgid '):
            index += 1
            continue
        msgid, index = strings(lines, index)
        plural = None
        if index < len(lines) and lines[index].startswith('msgid_plural '):
            plural, index = strings(lines, index)
        if msgid:
            if context is not None:
                out.append(f'msgctxt "{context}"')
            out.append(f'msgid "{msgid}"')
            if plural is None:
                out.append(f'msgstr "{pseudo(msgid)}"')
            else:
                out += [f'msgid_plural "{plural}"', f'msgstr[0] "{pseudo(msgid)}"',
                        f'msgstr[1] "{pseudo(plural)}"']
            out.append('')
        context = None
    open(output, 'w', encoding='utf-8').write('\n'.join(out))


if __name__ == '__main__':
    main(*sys.argv[1:])
