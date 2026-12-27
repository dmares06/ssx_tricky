import sys
from PIL import Image
out, cols, *names = sys.argv[1:]
cols = int(cols); ims = [Image.open(f'shots/{n}.png') for n in names]
w, h = ims[0].size
sheet = Image.new('RGB', (w * cols, h * ((len(ims) + cols - 1) // cols)))
for i, im in enumerate(ims): sheet.paste(im, ((i % cols) * w, (i // cols) * h))
sheet.save(f'shots/{out}.png')
