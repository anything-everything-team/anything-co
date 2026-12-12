from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import re, shutil
root=Path("work")
kit=root/"brand-kit"
apps={
"anything-co":("Anything Co","a53e2b","f8dece","A"),
"linkdesk":("LinkDesk","256044","dcefdc","LD"),
"quick-pages":("Quick Pages","78401c","f8e8d3","QP"),
"text-desk":("Text Desk","344989","dce4ff","Aa"),
"print-fit":("Print Fit","713e84","f0e0f6","PF"),
"fix-log":("Fix Log","964725","f9e2d6","FX"),
"batch-rename":("Batch Rename","315278","d9e9fb","BR"),
"club-calendar":("Club Calendar","715223","f7ecd4","CC"),
"what-changed":("What Changed?","69538a","ece3ff","±"),
"borrow-log":("Borrow Log","346045","def0e2","BL"),
"budget-split":("Budget Split","246261","d3eeea","BS"),
"quick-forms":("Quick Forms","595097","e9e0fb","QF"),
"business-lineup":("Business Lineup","254c62","dcebf1","AC"),
"restaurant-shift":("Restaurant Shift","983b30","f8e1db","RS"),
"store-counts":("Store Counts","496020","e8efd7","SC"),
"repair-board":("Repair Board","653d29","efdccf","RB"),
"custom-shops":("Custom Shops","494294","e5e2ff","CS")
}
font_file="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
def color(name): return "#"+name
def icon(path,bg,initials):
    image=Image.new("RGBA",(192,192))
    draw=ImageDraw.Draw(image)
    draw.rounded_rectangle((1,1,190,190),radius=51,fill=color(bg))
    draw.arc((119,-23,230,88),44,273,fill="#ffffff55",width=5)
    draw.arc((-31,121,79,231),230,451,fill="#ffffff55",width=5)
    white="#ffffff"
    def line(points): draw.line(points,fill=white,width=8,joint="curve")
    def box(bounds,r=10): draw.rounded_rectangle(bounds,radius=r,outline=white,width=8)
    def ring(bounds): draw.ellipse(bounds,outline=white,width=8)
    if initials=="LD":
        box((40,72,108,111),19); box((84,82,152,121),19)
    elif initials=="QP":
        box((55,43,137,148)); line([(70,75),(116,75)]); line([(70,96),(120,96)]); line([(70,117),(105,117)])
    elif initials=="PF":
        for x in (52,98):
            for y in (52,98): box((x,y,x+43,y+43),3)
    elif initials=="FX":
        box((50,55,143,140)); line([(68,96),(87,116),(124,78)])
    elif initials=="BR":
        line([(65,59),(65,134)]); line([(48,78),(65,59),(82,78)]); line([(126,135),(126,60)]); line([(109,116),(126,135),(143,116)])
    elif initials=="CC":
        box((47,57,145,141)); line([(50,82),(142,82)]); line([(72,48),(72,72)]); line([(120,48),(120,72)]); ring((85,97,107,119))
    elif initials=="BL":
        line([(50,83),(141,83)]); line([(122,65),(141,83),(122,101)]); line([(142,111),(51,111)]); line([(70,93),(51,111),(70,129)])
    elif initials=="BS":
        ring((48,48,144,144)); line([(96,49),(96,95),(141,95)])
    elif initials=="QF":
        box((53,43,140,148)); line([(73,76),(80,84),(91,68)]); line([(101,77),(123,77)]); line([(73,112),(80,120),(91,104)]); line([(101,113),(123,113)])
    elif initials in ("AC","CS"):
        box((49,78,143,144)); line([(43,78),(56,48),(137,48),(149,78)]); line([(43,78),(149,78)]); box((82,111,110,144),3)
    elif initials=="RS":
        ring((52,52,140,140)); ring((72,72,120,120)); line([(41,58),(41,132)]); line([(151,58),(151,132)])
    elif initials=="SC":
        box((50,78,142,145)); line([(50,79),(69,50),(124,50),(142,79)]); line([(70,81),(70,101),(120,101),(120,81)])
    elif initials=="RB":
        ring((49,49,143,143)); ring((74,74,118,118)); line([(96,40),(96,60)]); line([(96,131),(96,151)]); line([(40,96),(60,96)]); line([(132,96),(152,96)])
    else:
        font=ImageFont.truetype(font_file,98 if len(initials)==1 else 66)
        draw.text((95,94),initials,fill=white,font=font,anchor="mm")
    image.save(path)
for slug,(name,bg,tint,initials) in apps.items():
    project=root/slug
    folder=project/("site" if slug=="anything-co" else "public")
    if not (folder/"index.html").exists(): continue
    icon(folder/"logo.png",bg,initials)
    shutil.copy(kit/"theme.js",folder/"theme.js")
    css=(kit/"brand.css").read_text()+f"\n:root{{--ac-color:{color(bg)};--ac-tint:{color(tint)}}}\n"
    (folder/"brand.css").write_text(css)
    for file in folder.glob("*.html"):
        html=file.read_text()
        if 'href="/brand.css"' in html: continue
        variant={"anything-co":"main","linkdesk":"linkdesk","quick-pages":"quickpages"}.get(slug,"tool")
        html=html.replace('<html lang="en">',f'<html lang="en" class="ac-{variant}">')
        assets='<link rel="icon" href="/logo.png" type="image/png"><link rel="stylesheet" href="/brand.css"><script src="/theme.js"></script>'
        if "</head>" in html: html=html.replace("</head>",assets+"\n</head>",1)
        else: html=html.replace("<script src=",assets+'<script src=',1) if "<script src=" in html else html.replace("<header>",assets+"\n<header>",1)
        logo='<img src="/logo.png" width="38" height="38" alt="">'
        if slug=="anything-co":
            html=re.sub(r'<span class="mark" aria-hidden="true">A</span>',logo,html)
            html=html.replace('class="brand" href="#home"><img','class="brand ac-brand" href="#home"><img').replace('class="brand" href="/"><img','class="brand ac-brand" href="/"><img')
        elif slug=="linkdesk":
            html=html.replace('class="wordmark"','class="wordmark ac-brand"')
            html=re.sub(r'<span class="brand-mark" aria-hidden="true">.*?</span>',logo,html)
        else:
            html=html.replace('<header><a href="/">','<header><a class="ac-brand" href="/">'+logo,1)
        file.write_text(html)
    if slug!="anything-co":
        target=root/"anything-co/site/logos"
        target.mkdir(exist_ok=True)
        shutil.copy(folder/"logo.png",target/(slug+".png"))
