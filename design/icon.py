#!/usr/bin/env python3
"""Generates the app icon from the tiger artwork in animals.py: sky-blue square, red timer ring, tiger head with the open mouth.

  python3 design/icon.py          writes public/icon.svg (web/PWA icon, full bleed) and design/icon-foreground.svg
                                  (transparent, 432x432 = 108 dp at xxxhdpi, for the Android adaptive icon)

The Android foreground has to be a PNG (vector drawables can't do masks), so render design/icon-foreground.svg with a
transparent background to android/res/drawable/ic_foreground.png (432x432) and public/icon.svg to
android/store/de-DE/icon-512.png (512x512). Both steps are described in the README ("App icon").
"""
import os
import animals

HERE = os.path.dirname(os.path.abspath(__file__))

# the head only: the same layers as the app (back art, mouth, teeth, lips, front details), no body
back, front = animals.BUILDERS["tiger"]()[1:]
HEAD = f'{animals.MOUTH_DEFS}<g id="aniBack">{back}</g>{animals.MOUTH}{animals.LIPS}{front}'
HEAD_CX, HEAD_CY, HEAD_R = 385, 475, 236   # centre and radius of the face disc in the 768x1024 art space


def tiger_at(cx, cy, r):
    s = r / HEAD_R
    return f'<g transform="translate({cx} {cy}) scale({s:.4f}) translate({-HEAD_CX} {-HEAD_CY})">{HEAD}</g>'


# web / PWA icon: 512x512, ring r=190 (maskable safe zone is the inner 80 %), tiger inside the ring
WEB = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#7be0ff"/>
<circle cx="256" cy="256" r="190" fill="none" stroke="#ff5d73" stroke-width="28"/>
{tiger_at(256, 258, 150)}
</svg>
'''

# Android adaptive foreground: 432x432, content inside the central 66 dp (264 px) circle plus the ring; the ring is a 3/4 arc
# (the timer running) like before.
FG = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 432" width="432" height="432">
<path d="M216 86 A130 130 0 1 1 86 216" fill="none" stroke="#ff5d73" stroke-width="14" stroke-linecap="round"/>
{tiger_at(216, 218, 108)}
</svg>
'''

if __name__ == "__main__":
    open(os.path.join(HERE, "..", "public", "icon.svg"), "w").write(WEB)
    open(os.path.join(HERE, "icon-foreground.svg"), "w").write(FG)
    print("wrote public/icon.svg and design/icon-foreground.svg")
