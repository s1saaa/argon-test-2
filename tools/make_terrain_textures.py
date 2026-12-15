# Генерира безшевните текстури на терена: textures/terrain/snow.webp, rock.webp, rock_n.webp
# Пускане: python3 tools/make_terrain_textures.py  (пишe в /tmp/gl/tx – копирай в textures/terrain)
# Прави безшевни текстури: скала (от текстурата на ледника) и сняг (спектрален шум)
import numpy as np
from PIL import Image
def seamless(a):
    n = a.shape[0]
    b = np.roll(np.roll(a, n // 2, 0), n // 2, 1)
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    w = np.clip(1 - np.maximum(np.abs(x), np.abs(y)), 0, 1) ** 0.8  # 1 в центъра, 0 по ръбовете
    w = (w / w.max())[..., None]
    return a * w + b * (1 - w)
# --- сняг: 1024 px = 6 м ---
N = 1024; rng = np.random.default_rng(7)
fy = np.fft.fftfreq(N)[:, None] * N / 6.0  # цикли на метър
fx = np.fft.fftfreq(N)[None, :] * N / 6.0
def spectral(amp_fn):
    ph = np.exp(2j * np.pi * rng.random((N, N)))
    A = amp_fn(fx, fy); A[0, 0] = 0
    return np.real(np.fft.ifft2(A * ph))
f = np.hypot(fx, fy) + 1e-6
# вятърни вълнички (сасtrugi): удължени по x, дължина 0.2–0.7 м
ang = 0.35; ux = fx * np.cos(ang) + fy * np.sin(ang); uy = -fx * np.sin(ang) + fy * np.cos(ang)
rip = spectral(lambda fx_, fy_: np.exp(-((np.abs(ux) - 2.2) / 1.0) ** 2) * np.exp(-(uy / 0.45) ** 2))
soft = spectral(lambda fx_, fy_: f ** -2.2 * (f > 0.15))           # меки преспи
grain = spectral(lambda fx_, fy_: np.exp(-(f / 60) ** 2) * (f > 8))  # зърнеста повърхност
def nz(a): return (a - a.mean()) / a.std()
H = nz(soft) * 0.02 + nz(rip) * 0.004 * (0.6 + 0.4 * np.tanh(nz(soft))) + nz(grain) * 0.0006
px = 6.0 / N
gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * px); gz = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / (2 * px)
l = np.sqrt(gx ** 2 + gz ** 2 + 1)
nx, nzz = -gx / l, -gz / l
print('normal spread', np.abs(nx).mean(), np.abs(nzz).mean())
alb = 0.5 + 0.5 * np.tanh(nz(soft) * 0.8)  # по-високите места малко по-светли
alb = 0.75 * alb + 0.25 * (0.5 + 0.5 * np.tanh(nz(grain)))
out = np.stack([(nx * 0.5 + 0.5), (nzz * 0.5 + 0.5), alb], -1)
Image.fromarray((out * 255).clip(0, 255).astype(np.uint8)).save('/tmp/gl/tx/snow.webp', quality=92)
# превю на релефа под светлина
L = np.array([-0.5, 0.55, -0.3]); L /= np.linalg.norm(L)
sh = (nx * L[0] + (1 / l) * L[1] + nzz * L[2]).clip(0, 1) * (0.85 + 0.15 * alb)
Image.fromarray((sh / sh.max() * 255).astype(np.uint8)).resize((512, 512)).save('/tmp/gl/snow_lit.jpg')
# Безшевна скала със снежни ивици (512 px = 4 м). Ивиците вървят по v (надолу по склона при triplanar).
import numpy as np
from PIL import Image
N = 512; rng = np.random.default_rng(3)
fy = np.fft.fftfreq(N)[:, None] * N; fx = np.fft.fftfreq(N)[None, :] * N
def spec(sx, sy, p, lo=0.5):
    f = np.hypot(fx * sx, fy * sy) + 1e-6
    A = f ** -p * (f > lo); A[0, 0] = 0
    a = np.real(np.fft.ifft2(A * np.exp(2j * np.pi * rng.random((N, N)))))
    return (a - a.mean()) / a.std()
ridge = 1 - np.abs(spec(1.0, 0.28, 1.7))            # ръбести пукнатини, удължени по v
ridge2 = 1 - np.abs(spec(1.0, 0.4, 1.5, 3))
H = ridge * 0.6 + ridge2 * 0.3 + spec(1, 1, 2.2) * 0.35
H = (H - H.min()) / (H.max() - H.min())
var = spec(1, 1, 1.4, 1)
rock = np.stack([0.30 + 0.07 * np.tanh(var), 0.29 + 0.065 * np.tanh(var), 0.26 + 0.055 * np.tanh(var)], -1)
rock *= (0.55 + 0.65 * H)[..., None]                  # вдлъбнатините са тъмни
sn = spec(1.3, 0.22, 1.6)                               # сняг в ивици
snowK = np.clip((sn * 0.9 + (H - 0.55) * 2.2 - 0.35) * 1.6, 0, 1)
snowK = snowK ** 1.3
col = rock * (1 - snowK[..., None]) + np.array([0.86, 0.88, 0.9]) * snowK[..., None]
Image.fromarray((np.clip(col, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save('/tmp/gl/tx/rock.webp', quality=90)
px = 4.0 / N; Hm = H * 0.12 + snowK * 0.01
gx = (np.roll(Hm, -1, 1) - np.roll(Hm, 1, 1)) / (2 * px); gy = (np.roll(Hm, -1, 0) - np.roll(Hm, 1, 0)) / (2 * px)
l = np.sqrt(gx ** 2 + gy ** 2 + 1)
nm = np.stack([-gx / l * 0.5 + 0.5, -gy / l * 0.5 + 0.5, 1 / l], -1)
Image.fromarray((nm * 255).astype(np.uint8)).save('/tmp/gl/tx/rock_n.webp', quality=92)
L = np.array([-0.5, -0.4, 0.75]); L /= np.linalg.norm(L)
sh = np.clip((-gx * L[0] - gy * L[1] + L[2]) / l, 0, 1)[..., None] * np.clip(col, 0, 1) ** (1 / 2.2)
Image.fromarray((np.tile(sh, (2, 2, 1)) / sh.max() * 255).astype(np.uint8)).save('/tmp/gl/rock_tiled.jpg')
# Безшевна текстура за релефа на водата (512 px = 1 плочка): вълнички, по-дълги напреки на течението
import numpy as np
from PIL import Image
N = 512; rng = np.random.default_rng(11)
fy = np.fft.fftfreq(N)[:, None] * N; fx = np.fft.fftfreq(N)[None, :] * N
f = np.hypot(fx * 1.0, fy * 0.6) + 1e-6
A = np.exp(-(f / 22) ** 2) * (f > 2.5) * f ** -0.8; A[0, 0] = 0
H = np.real(np.fft.ifft2(A * np.exp(2j * np.pi * rng.random((N, N)))))
H = (H - H.mean()) / H.std()
H = np.sign(H) * np.abs(H) ** 0.85  # по-остри гребени
gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * 0.5; gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * 0.5
s = 6.0; l = np.sqrt((gx * s) ** 2 + (gy * s) ** 2 + 1)
n = np.stack([-gx * s / l * 0.5 + 0.5, -gy * s / l * 0.5 + 0.5, 1 / l], -1)
print('spread', np.abs(n[..., 0] - 0.5).mean())
Image.fromarray((n * 255).astype(np.uint8)).save('/home/claude/argon/textures/terrain/water_n.webp', quality=92)
