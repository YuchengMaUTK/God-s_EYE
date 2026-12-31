"""Rebuild short, aligned bursts around the pre-existing, manually located test views.

Only geometry enters the motion check. Stop on a bad planar fit, a missing strip,
or a lost corner. The output contains no answer key or predicted colours.
"""
import json
import os
from collections import Counter
from pathlib import Path

for k in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[k] = '1'
import cv2 as cv
import numpy as np

cv.setNumThreads(1)
cv.ocl.setUseOpenCL(False)
dev = Path(__file__).resolve().parents[2]
source = dev.parents[2] / 'plans/GodsEye867_real_20261213'
assets = dev / 'assets/coach'
original = assets / 'colour-real-v1'
dest = assets / 'light-abc'
unit = np.float32([[0, 0], [3, 0], [3, 3], [0, 3]])


def read(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))


def project(p, m):
    return cv.perspectiveTransform(p.reshape(-1, 1, 2), m).reshape(-1, 2)


def seeds(gray, quad):
    # Find corners in *each* strip of the face, including partially visible tiles.
    H = cv.getPerspectiveTransform(unit, quad)
    groups = []
    for y in range(3):
        for x in range(3):
            mask = np.zeros_like(gray)
            box = project(unit / 3 + np.float32([x, y]), H)
            cv.fillConvexPoly(mask, np.rint(box).astype('i'), 255)
            q = cv.goodFeaturesToTrack(gray, 13, .02, 5, mask=mask, blockSize=5)
            if q is not None:
                groups.extend(q.reshape(-1, 2))
    p = np.unique(np.float32(groups).reshape(-1, 2), axis=0)
    return p, project(p, np.linalg.inv(H)) if len(p) else p


def track(anchor, current, quad, points, uv, last):
    if len(points) < 10:
        return None
    # Refit from the original anchors each time, avoiding cumulative drift.
    args = dict(winSize=(19, 19), maxLevel=3,
                criteria=(cv.TERM_CRITERIA_COUNT | cv.TERM_CRITERIA_EPS, 20, .02))
    target, ok, _ = cv.calcOpticalFlowPyrLK(
        anchor, current, points, project(points, last),
        flags=cv.OPTFLOW_USE_INITIAL_FLOW, **args)
    back, valid, _ = cv.calcOpticalFlowPyrLK(current, anchor, target, None, **args)
    good = (ok.ravel() > 0) & (valid.ravel() > 0) & (np.linalg.norm(back - points, axis=1) < 1.5)
    if good.sum() < max(10, len(points) * .55):
        return None
    H, _ = cv.findHomography(points[good], target[good], cv.RANSAC, 2.7, maxIters=300)
    if H is None or not np.isfinite(H).all():
        return None
    # Reject changing layers or a hand moving independently of the board.
    aligned = good & (np.linalg.norm(project(points, H) - target, axis=1) < 3.2)
    if aligned.sum() < max(10, good.sum() * .8, len(points) * .56):
        return None
    for stripe in uv.T:
        for i in range(3):
            region = (stripe >= i - .025) & (stripe <= i + 1.025)
            if (region & aligned).sum() < max(2, region.sum() * .45):
                return None
    if cv.contourArea(cv.convexHull(uv[aligned])) < 4.4:
        return None
    q = project(quad, H)
    if q.min() < 3 or q.max() > 380 or not cv.isContourConvex(q):
        return None
    if np.linalg.norm(q - project(quad, last), axis=1).max() > 43:
        return None
    ratio = cv.contourArea(q) / cv.contourArea(quad)
    return H if .68 <= ratio <= 1.45 else None


def burst(row, roi, file, loc):
    key = row['id']
    side = roi['side']
    quad = np.float32(row['quad'])
    center = quad.mean(axis=0)
    q192 = (quad - center) * (192 / side) + 95.5
    assert np.max(np.abs(q192 - project(unit, np.float64(roi['H'])))) < .003
    q384 = q192 * 2 + .5
    mat = np.array([[side / 384, 0, center[0] - 191.5 * side / 384],
                    [0, side / 384, center[1] - 191.5 * side / 384]])
    # Preserve the original benchmark's sampling, including its downscale step.
    w, h = row['W'], row['H']
    x, y, s = loc['x'], loc['y'], loc['s']
    x0, y0, x1, y1 = max(0, x-s), max(0, y-s), min(w, x+2*s), min(h, y+2*s)
    scale = min(1, 1024 / max(w, h))
    size = (round((x1-x0) * scale), round((y1-y0) * scale))
    ratio = np.asarray(size) / [x1-x0, y1-y0]
    mid = (center - np.array([x0, y0]) + .5) * ratio - .5
    sx, sy = side * ratio / 192
    J = np.array([[sx, 0, mid[0]-95.5*sx], [0, sy, mid[1]-95.5*sy]])
    fx = float(max(w, h) * 192 / side)
    cx, cy = (95.5 + (np.array([w/2, h/2]) - center) * 192 / side).tolist()
    K = np.float64([[fx, 0, cx], [0, fx, cy], [0, 0, 1]])
    model = np.float32([[-1,-1,0], [1,-1,0], [1,1,0], [-1,1,0]])
    cap = cv.VideoCapture(str(file), cv.CAP_FFMPEG, [cv.CAP_PROP_N_THREADS, 1]
                          if hasattr(cv, 'CAP_PROP_N_THREADS') else [])
    assert cap.isOpened(), file
    fps = cap.get(cv.CAP_PROP_FPS)
    if row['frame']:
        assert cap.set(cv.CAP_PROP_POS_FRAMES, row['frame'])
    frames = []
    offsets = sorted({min(round(i * fps / 14), int(fps / 2)) for i in range(8)})
    last = np.eye(3)
    try:
        for n in range(offsets[-1] + 1):
            if not cap.grab():
                break
            if n not in offsets:
                continue
            ok, image = cap.retrieve()
            assert ok and image.shape[:2] == (row['H'], row['W']), key
            stamp = cap.get(cv.CAP_PROP_POS_MSEC)
            if n == 0:
                base_stamp = stamp
            t = (stamp - base_stamp) / 1000
            if n and t <= frames[-1]['t']:
                t = n / fps
            if t > .50001:
                break
            crop = cv.warpAffine(image, mat, (384, 384), flags=cv.INTER_LINEAR | cv.WARP_INVERSE_MAP)
            gray = cv.cvtColor(crop, cv.COLOR_BGR2GRAY)
            if not n:
                anchor = gray
                points, uv = seeds(gray, q384)
            else:
                last = track(anchor, gray, q384, points, uv, last)
                if last is None:
                    break
            view = image[y0:y1, x0:x1]
            if scale < 1:
                view = cv.resize(view, size, interpolation=cv.INTER_AREA)
            small = cv.warpAffine(view, J, (192, 192), flags=cv.INTER_LINEAR | cv.WARP_INVERSE_MAP,
                                  borderValue=(44,41,38))
            name = f'frames/{key}-{n}.rgba'
            (dest / name).write_bytes(cv.cvtColor(small, cv.COLOR_BGR2RGBA).tobytes())
            mapped = (project(q384, last) - .5) / 2
            if n:
                H = cv.getPerspectiveTransform(unit, mapped).tolist()
                ok, rvec, _ = cv.solvePnP(model, mapped, K, None, flags=cv.SOLVEPNP_IPPE)
                normal = (cv.Rodrigues(rvec)[0][:,2] * [-1,-1,1]).tolist() if ok else [0,0,1]
                if not np.isfinite(normal).all():
                    normal = [0,0,1]
            else:
                H, normal = roi['H'], roi['normal']
            frames.append(dict(t=round(t, 6), quad=mapped.tolist(), side=side, file=name,
                               H=H, normal=normal, fx=fx, cx=cx, cy=cy))
    finally:
        cap.release()
    assert frames
    return dict(id=key, clip=row['clip'], frames=frames)


def main():
    cv.setRNGSeed(1)
    (dest / 'frames').mkdir(parents=True, exist_ok=True)
    cohort = read(original / 'cohort.json')
    rois = read(original / 'rois.json')
    locations = {**read(original / 'locations.json'), **read(original / 'rebox.json')}
    inputs = {}
    for folder, sub in [('local57', 'clips'), ('online67', 'inputs')]:
        for name, item in read(source / folder / 'input.json').items():
            inputs[name] = (source / folder / sub / item['file'], item.get('sha', item.get('sha256')))
    clips = []
    for row in cohort:
        file, sha = inputs[row['clip']]
        assert row['sha'] == sha, row['clip']
        clips.append(burst(row, rois[row['id']], file, locations[row['id']]))
        if len(clips) % 20 == 0:
            print('Complete', len(clips), flush=True)
    assert len(clips) == 116
    (dest / 'clips.json').write_text(json.dumps(clips, separators=(',', ':')), encoding='utf-8')
    print('Clips', len({x['clip'] for x in clips}), 'faces', len(clips),
          'frames', sum(len(x['frames']) for x in clips),
          'burst lengths', sorted(Counter(len(x['frames']) for x in clips).items()))


if __name__ == '__main__':
    main()
