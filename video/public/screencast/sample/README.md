# Sample take

A synthetic OBS take, the screencast compositions' default props, so anyone can open them
without a recording. Real takes go next to this folder in `public/screencast/` and stay out of
git.

- `screen.mp4`: 3456x2234, a MacBook display's shape: colour bars with a counter of seconds.
- `camera.mp4`: 1920x1080, a counter of seconds in the centre, where the circle crops it.
- `voice.m4a`: a 1 kHz beep of 0.1 s on every second, starting 2 frames late, as OBS's main
  recording does (the `voice.offset` prop of 2).

Both videos flash white for the first 3 frames of every second: with the offset right, each
beep starts on a flash. All are 30 fps, 13 s long; the voice 2 frames longer
(13 + 2 / 30 = 13.067 s).

## Rebuild

```sh
FLASH="drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='lt(mod(n\,30)\,3)'"
ENCODE="-c:v libx264 -preset veryslow -crf 30 -pix_fmt yuv420p -movflags +faststart"
ffmpeg -f lavfi -i "smptehdbars=size=3456x2234:rate=30:duration=13" \
  -f lavfi -i "testsrc=size=1152x648:rate=30:duration=13" \
  -filter_complex "[0][1]overlay=x=(W-w)/2:y=(H-h)/2,$FLASH" $ENCODE screen.mp4
ffmpeg -f lavfi -i "color=c=0x333333:size=1920x1080:rate=30:duration=13" \
  -f lavfi -i "testsrc=size=640x360:rate=30:duration=13" \
  -filter_complex "[0][1]overlay=x=(W-w)/2:y=(H-h)/2,$FLASH" $ENCODE camera.mp4
ffmpeg -f lavfi \
  -i "aevalsrc='0.5*sin(2*PI*1000*t)*gte(t\,2/30)*lt(mod(t-2/30\,1)\,0.1)':s=48000:d=13.0667" \
  -c:a aac -b:a 64k -movflags +faststart voice.m4a
```
