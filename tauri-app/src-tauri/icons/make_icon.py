from PIL import Image, ImageDraw
from pathlib import Path
out = Path(r"C:\Users\ego\Desktop\Together\tauri-app\src-tauri\icons")
size = 256
im = Image.new('RGBA', (size,size), (10,14,28,255))
d = ImageDraw.Draw(im)
# rounded dark card
try:
    d.rounded_rectangle((12,12,244,244), radius=54, fill=(15,23,42,255), outline=(81,92,230,255), width=6)
except AttributeError:
    d.rectangle((12,12,244,244), fill=(15,23,42,255), outline=(81,92,230,255), width=6)
# two connected circles / hearts
purple=(139,92,246,255); cyan=(34,211,238,255); white=(248,250,252,255)
d.ellipse((48,72,132,156), fill=purple)
d.ellipse((124,72,208,156), fill=cyan)
# bridge
d.rounded_rectangle((95,103,161,125), radius=11, fill=white)
# small screen mark
d.rounded_rectangle((65,166,191,193), radius=9, fill=(30,41,59,255), outline=(148,163,184,255), width=3)
d.line((103,207,153,207), fill=white, width=8)
d.line((128,193,128,207), fill=white, width=8)
# export source and ico
im.save(out / 'icon.png')
im.save(out / 'icon.ico', sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
print(out / 'icon.ico')
