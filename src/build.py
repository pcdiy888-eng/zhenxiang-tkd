import pathlib
d=pathlib.Path(__file__).parent
js='\n'.join((d/f).read_text() for f in ['peerjs.min.js','qrcode.js','rules.js','net.js']).replace('</script','<\\/script')
import re
js=re.sub(r'//# sourceMappingURL=.*','',js)

(d.parent/'index.html').write_text((d/'app.html').read_text().replace('/*INLINE*/',js))
