# PyInstaller spec — bundles static assets into a single onefile exe.
# Build:  pyinstaller build.spec
#
# Exe icon: drop your icon.ico in the project root and the build will use it.
# Browser favicon / topbar logo: drop your files in static/ (logo.svg or logo.png,
# favicon.svg, favicon.png, apple-touch-icon.png). They get auto-bundled because
# the whole static/ directory is added.

import os
from PyInstaller.utils.hooks import collect_submodules

block_cipher = None

datas = [
    ('static', 'static'),
]
# If you drop a fonts/ folder next to app.py it will also be bundled.
if os.path.isdir('fonts'):
    datas.append(('fonts', 'fonts'))

# Optional exe icon. Generate one from your logo:
#   pip install pillow
#   python -c "from PIL import Image; Image.open('your-logo.png').save('icon.ico', sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])"
icon_file = 'icon.ico' if os.path.isfile('icon.ico') else None

a = Analysis(
    ['app.py'],
    pathex=[],
    binaries=[],
    datas=datas,
    hiddenimports=collect_submodules('cv2') + collect_submodules('PIL'),
    hookspath=[],
    runtime_hooks=[],
    excludes=[
        'tkinter',
        'matplotlib',
        'pytest',
        'IPython',
        'notebook',
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)
pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name='number-mask-editor',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=True,        # keep console so user can see the localhost URL / errors
    disable_windowed_traceback=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=icon_file,
)
