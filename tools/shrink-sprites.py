"""Makes lighter copies of a folder of expression pictures, animated or still, for phones.

    pip install pillow
    python shrink-sprites.py "my sprites/Seraphina" "my sprites/Seraphina small"

The originals are only read. Every picture becomes a WebP of the same name, at most --height pixels tall, and an
animation keeps every second frame at the same speed (--keep-every 1 keeps them all).
"""
import argparse
import os
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

KINDS = ('.webp', '.gif', '.png', '.apng', '.jpg', '.jpeg')


def shrink(job):
    source, target, height, step, quality = job
    try:
        with Image.open(source) as picture:
            count = getattr(picture, 'n_frames', 1)
            scale = min(1, height / picture.height)
            size = (max(1, round(picture.width * scale)), max(1, round(picture.height * scale)))
            frames, times = [], []
            for n in range(count):
                picture.seek(n)
                picture.load()
                times.append(int(picture.info.get('duration') or 40))
                if n % step == 0:
                    frames.append(picture.convert('RGBA').resize(size, Image.LANCZOS))
        options = {'quality': quality, 'alpha_quality': 85, 'method': 4}
        if len(frames) > 1:
            # A frame that stays also takes the time of the ones left out after it.
            options.update(save_all=True, append_images=frames[1:], loop=0,
                           duration=[sum(times[n:n + step]) for n in range(0, count, step)])
        frames[0].save(target, 'WEBP', **options)
        return os.path.basename(source), os.path.getsize(source), os.path.getsize(target), ''
    except Exception as error:  # one bad picture does not stop the rest
        return os.path.basename(source), 0, 0, str(error)


def main():
    ask = argparse.ArgumentParser(description='Makes lighter copies of expression pictures for phones.')
    ask.add_argument('source', help='the folder with your pictures')
    ask.add_argument('target', help='a new folder for the small copies')
    ask.add_argument('--height', type=int, default=720, help='tallest a copy may be, in pixels (720)')
    ask.add_argument('--keep-every', type=int, default=2, help='keep every Nth frame of an animation (2)')
    ask.add_argument('--quality', type=int, default=75, help='1 to 100 (75)')
    a = ask.parse_args()
    if a.height < 1 or a.keep_every < 1:
        sys.exit('--height and --keep-every must be 1 or more.')
    if not os.path.isdir(a.source):
        sys.exit(f'No such folder: {a.source}')
    if os.path.isdir(a.target) and os.listdir(a.target):
        sys.exit('The second folder has files in it already. Name a new one, so nothing is overwritten.')
    names = sorted(n for n in os.listdir(a.source) if n.lower().endswith(KINDS))
    stems = [os.path.splitext(n)[0] for n in names]
    if len({s.lower() for s in stems}) != len(stems):
        sys.exit('Two pictures have the same name with a different ending. Keep one of them.')
    if not names:
        sys.exit('No pictures in that folder.')
    os.makedirs(a.target, exist_ok=True)
    jobs = [(os.path.join(a.source, n), os.path.join(a.target, s + '.webp'), a.height, a.keep_every, a.quality)
            for n, s in zip(names, stems)]
    before = after = failed = 0
    with ProcessPoolExecutor(max(1, min(6, (os.cpu_count() or 2) // 2))) as pool:
        for name, old, new, error in pool.map(shrink, jobs):
            failed += bool(error)
            before, after = before + old, after + new
            print(f'{name}: not done, {error}' if error else f'{name}: {old / 2**20:.1f} MB to {new / 2**20:.1f} MB')
    print(f'{len(jobs) - failed} pictures, {before / 2**20:.0f} MB to {after / 2**20:.0f} MB')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
