% Heavier work: Monte Carlo, sieve, big matrices, sorting, cellular automaton and a fractal. Checks use known results.
rng(1);
n = 200000;
p = rand(n, 2);
est = 4*mean(sum(p.^2, 2) <= 1);
check('Monte Carlo pi within 1%', abs(est - pi)/pi < 0.01);
N = 1000000;
sieve = true(1, N); sieve(1) = false;
for k = 2:floor(sqrt(N))
    if sieve(k), sieve(k*k:k:N) = false; end
end
check('prime count below 1e6 is 78498', sum(sieve) == 78498);
A = rand(400); B = rand(400);
C = A*B;
check('400x400 matrix product', abs(C(7, 9) - A(7, :)*B(:, 9)) < 1e-9);
check('inverse of a 300x300 matrix', norm(inv(A(1:300, 1:300))*A(1:300, 1:300) - eye(300)) < 1e-6);
v = rand(1, 500000);
s = sort(v);
check('sort of half a million numbers', issorted(s));
check('cumsum of ones', cumsum(ones(1, 100000))(end) == 100000);
% random walk
steps = 2*(rand(1, 20000) > 0.5) - 1;
walk = cumsum(steps);
check('random walk ends within 6 standard deviations', abs(walk(end)) < 6*sqrt(20000));
% Game of life on a torus: a glider returns to its shape after 4 steps shifted by (1,1)
G = zeros(16); G(2, 3) = 1; G(3, 4) = 1; G(4, 2:4) = 1;
G0 = G;
K = [1 1 1; 1 0 1; 1 1 1];
for gen = 1:4
    nb = zeros(16);
    for dx = -1:1
        for dy = -1:1
            if dx ~= 0 || dy ~= 0, nb = nb + circshift(G, [dx dy]); end
        end
    end
    G = double((G == 1 & (nb == 2 | nb == 3)) | (G == 0 & nb == 3));
end
check('glider moves one cell diagonally in 4 generations', isequal(circshift(G0, [1 1]), G));
% Mandelbrot
nx = 160; ny = 120;
[cx, cy] = meshgrid(linspace(-2, 1, nx), linspace(-1.2, 1.2, ny));
c = cx + 1i*cy;
z = zeros(size(c)); iters = zeros(size(c));
for k = 1:60
    z = z.^2 + c;
    alive = abs(z) <= 2;
    iters = iters + alive;
    z(~alive) = 2;
end
check('the origin is inside the Mandelbrot set', iters(round(ny/2), round(nx*2/3)) == 60);
check('the point -2+1.2i escapes at once', iters(ny, 1) < 5);
figure; imagesc(iters); colormap(hot); colorbar; title('Mandelbrot iterations');
figure; plot(1:numel(walk), walk); title('Random walk'); xlabel('step'); ylabel('position');
tic; s2 = 0; for i = 1:300000, s2 = s2 + sqrt(i); end; el = toc; %#ok<NASGU>
check('a 300000-step loop gives the right sum', abs(s2 - (2/3)*300000^1.5) / s2 < 1e-3);
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
