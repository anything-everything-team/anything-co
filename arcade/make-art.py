from PIL import Image,ImageDraw
from random import Random
from math import sin,cos,pi
from pathlib import Path
p=Path("public")
rng=Random(42)
def scaled(img,name):
    img.resize((img.width*4,img.height*4),Image.Resampling.NEAREST).save(p/(name+".webp"),lossless=True)
def sky(w,h,a,b):
    img=Image.new("RGB",(w,h))
    d=ImageDraw.Draw(img)
    for y in range(h):
        ratio=y/max(1,h-1)
        d.line((0,y,w,y),fill=tuple(round(x+(z-x)*ratio) for x,z in zip(a,b)))
    return img,d
def stars(d,w,h):
    for _ in range(w*h//95):
        x,y=rng.randrange(w),rng.randrange(h)
        d.point((x,y),fill=rng.choice(["#7c8fc4","#b9a9f9","#ffdfb5","#4b6489"]))
def ship(d,x,y):
    d.polygon([(x,y-11),(x-7,y+7),(x-2,y+5),(x+2,y+5),(x+7,y+7)],fill="#e5f9fa")
    d.rectangle((x-1,y-4,x+1,y+1),fill="#6354ad")
    d.polygon([(x-3,y+6),(x+3,y+6),(x,y+16)],fill="#8df2c5")
def blossom(d,x,y,color):
    d.line((x,y+10,x,y+1),fill="#86d2a4",width=2)
    for a in range(5):
        xx=x+round(cos(a*2*pi/5)*4)
        yy=y+round(sin(a*2*pi/5)*4)
        d.ellipse((xx-3,yy-3,xx+3,yy+3),fill=color)
    d.rectangle((x-1,y-1,x+1,y+1),fill="#fff0ad")
hero,d=sky(172,130,(20,29,64),(36,26,58))
stars(d,172,112)
for idx in range(4):
    y=93+idx*5
    d.line((0,y,172,y),fill="#42517a")
for x in range(-100,300,20): d.line((86+(x-86)*.28,88,x,130),fill="#405074")
d.ellipse((122,17,154,49),fill="#8c72d2")
d.polygon([(127,30),(153,19),(150,30),(123,42)],fill="#b296f1")
for x,y,color in [(40,81,"#4e668f"),(104,90,"#61447f"),(83,108,"#41756f")]:
    d.polygon([(x-18,y-6),(x,y-14),(x+19,y-6),(x,y+4)],fill=color)
    d.polygon([(x-18,y-6),(x,y+4),(x,y+11),(x-18,y+1)],fill="#23334d")
    d.polygon([(x,y+4),(x+19,y-6),(x+19,y+1),(x,y+11)],fill="#161e3e")
ship(d,80,51)
for x,y,c in [(29,68,"#f8a399"),(43,65,"#d4b5ff"),(105,77,"#8df2c5"),(114,78,"#ffd37f")]: blossom(d,x,y,c)
scaled(hero,"arcade")
img,d=sky(120,66,(35,27,67),(55,39,98))
for yy in range(4):
    for xx in range(7):
        x=20+xx*12;y=8+yy*12
        d.rounded_rectangle((x,y,x+10,y+10),radius=1,fill="#424779",outline="#62659c")
path=[(0,3),(1,3),(1,2),(2,2),(2,1),(3,1),(4,1),(4,0),(5,0),(6,0)]
for a,b in zip(path,path[1:]): d.line((25+a[0]*12,13+a[1]*12,25+b[0]*12,13+b[1]*12),fill="#9becd0",width=4)
for x,y in [(0,3),(2,1),(6,0)]:
    x=25+x*12;y=13+y*12;d.rectangle((x-3,y-3,x+3,y+3),fill="#ffdf9e")
scaled(img,"tile")
img,d=sky(120,66,(17,35,71),(29,24,66));stars(d,120,66)
for x,y in [(31,22),(58,31),(88,19)]:d.ellipse((x-8,y-12,x+8,y+12),outline="#9f91f0",width=2)
d.polygon([(0,58),(21,53),(40,61),(60,56),(88,60),(109,51),(120,54),(120,65),(0,65)],fill="#263b60")
ship(d,55,24);scaled(img,"orbit")
img,d=sky(120,66,(28,60,59),(25,42,60))
for i in range(4):
    y=47+i*5
    d.line((20-i*5,y,100+i*5,y),fill="#44766f")
for x,y,c in [(26,44,"#ebb6f0"),(50,37,"#ffae9c"),(72,49,"#ffc981"),(94,38,"#a7e5d4"),(63,20,"#d2bbfe")]:blossom(d,x,y,c)
scaled(img,"garden")
img,d=sky(120,66,(22,31,64),(26,38,84));stars(d,120,66)
for x,y in [(30,36),(86,36)]:
    d.rounded_rectangle((x-13,y-12,x+13,y+12),radius=3,outline="#98bafa",fill="#253359",width=2)
    d.rectangle((x-5,y-4,x+5,y+4),fill="#b9a9f9")
for x in range(45,73,4):d.rectangle((x,34,x+1,35),fill="#8df2c5")
d.arc((43,8,74,41),192,350,fill="#9cf3d1",width=2)
d.arc((48,15,68,38),191,350,fill="#c2a6fa",width=2)
scaled(img,"signal")
img=Image.new("RGBA",(128,128))
d=ImageDraw.Draw(img)
d.rounded_rectangle((0,0,127,127),radius=31,fill="#254c61")
d.rounded_rectangle((25,31,103,95),radius=17,outline="#8ef0c5",width=6)
d.line((39,63,63,63),fill="#8ef0c5",width=6);d.line((51,51,51,75),fill="#8ef0c5",width=6)
d.ellipse((73,54,83,64),fill="#bca6ff");d.ellipse((85,64,94,73),fill="#bca6ff")
img.save(p/"logo.png")
