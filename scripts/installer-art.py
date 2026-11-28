"""Render first-party NSIS artwork from the existing DevPulse logo."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
root = Path(__file__).resolve().parents[1]
target = root / "scripts" / "installer" / "art"
target.mkdir(parents=True, exist_ok=True)
logo = Image.open(root / "desktop" / "assets" / "icon.png").convert("RGBA")
font_path = Path("C:/Windows/Fonts/segoeui.ttf")
def font(size):
    return ImageFont.truetype(str(font_path), size)
canvas = Image.new("RGB", (164, 314), (8, 8, 8))
draw = ImageDraw.Draw(canvas)
for y in range(314):
    for x in range(164):
        glow = max(0, 1 - (((x-35)/230)**2 + ((y-35)/280)**2)) * .5
        canvas.putpixel((x,y),(int(8+28*glow),)*3)
draw = ImageDraw.Draw(canvas)
draw.rounded_rectangle((18,30,146,160),radius=22,fill=(24,24,24),outline=(64,64,64))
draw.line((32,31,132,31),fill=(119,119,119))
icon = logo.resize((74,74), Image.Resampling.LANCZOS)
canvas.paste(icon,(45,58),icon)
draw.text((20,184),"DevPulse",font=font(24),fill=(255,255,255))
draw.text((21,220),"Build with focus.",font=font(13),fill=(185,185,185))
draw.text((21,282),"BY CAYN",font=font(9),fill=(145,145,145))
canvas.save(target / "welcome.bmp")
header = Image.new("RGB",(150,57),(8,8,8))
small = logo.resize((32,32),Image.Resampling.LANCZOS)
header.paste(small,(4,12),small)
ImageDraw.Draw(header).text((44,16),"DevPulse",font=font(18),fill=(255,255,255))
header.save(target / "header.bmp")
print("Rendered DevPulse installer artwork.")
