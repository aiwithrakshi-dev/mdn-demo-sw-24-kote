#!/usr/bin/env python3
# Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
import json, sys
from PIL import Image
spec=json.load(sys.stdin)
out=Image.new('RGB',(spec['width'],spec['height']))
for part in spec['parts']:
    im=Image.open(part['file']).convert('RGB')
    top=max(0,part['cropTop'])
    h=min(spec['height']-part['y'],im.height-top)
    if h>0: out.paste(im.crop((0,top,spec['width'],top+h)),(0,part['y']))
out.save(spec['output'],optimize=True)
