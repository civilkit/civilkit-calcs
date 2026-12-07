% ODEs, root finding, optimisation, quadrature, interpolation, polynomials.
[t, y] = ode45(@(t, y) -2*y, [0 2], 1);
check('ode45 exponential decay', abs(y(end) - exp(-4)) < 1e-3);
w = 3;
[t, y] = ode45(@(t, y) [y(2); -w^2*y(1)], [0 4], [1; 0]);
check('ode45 oscillator position', abs(y(end, 1) - cos(w*4)) < 5e-3);
energy = 0.5*y(:, 2).^2 + 0.5*w^2*y(:, 1).^2;
check('ode45 oscillator conserves energy', max(abs(energy - energy(1))) < 5e-2);
lv = @(t, z) [1.0*z(1) - 0.5*z(1)*z(2); 0.2*z(1)*z(2) - 0.6*z(2)];
[tl, zl] = ode45(lv, [0 20], [4; 2]);
check('Lotka-Volterra stays positive', all(zl(:) > 0));
opts = odeset('RelTol', 1e-8, 'AbsTol', 1e-10);
[t, y] = ode45(@(t, y) cos(t), [0 pi], 0, opts);
check('odeset tight tolerance', abs(y(end) - 0) < 1e-6);
[ts, ys] = ode23(@(t, y) -y, [0 1], 1);
check('ode23', abs(ys(end) - exp(-1)) < 1e-2);
check('fzero cubic', abs(fzero(@(x) x^3 - 2*x - 5, 2) - 2.0945514815) < 1e-8);
check('fzero on an interval', abs(fzero(@cos, [1 2]) - pi/2) < 1e-8);
[xm, fv] = fminsearch(@(p) (1 - p(1))^2 + 100*(p(2) - p(1)^2)^2, [-1.2 1]);
check('fminsearch Rosenbrock', norm(xm - [1 1]) < 1e-2 && fv < 1e-4);
[xb, fb] = fminbnd(@(x) (x - 2)^2 + 1, 0, 5);
check('fminbnd', abs(xb - 2) < 1e-4 && abs(fb - 1) < 1e-8);
check('integral', abs(integral(@(x) exp(-x.^2), 0, 1) - 0.746824132812427) < 1e-10);
check('integral to infinity', abs(integral(@(x) exp(-x), 0, Inf) - 1) < 1e-8);
check('quad', abs(quad(@(x) sin(x), 0, pi) - 2) < 1e-6);
x = linspace(0, pi, 1001);
check('trapz', abs(trapz(x, sin(x)) - 2) < 1e-5);
check('cumtrapz end', abs(cumtrapz(x, sin(x))(end) - 2) < 1e-5);
check('integral2', abs(integral2(@(x, y) x.*y, 0, 1, 0, 2) - 1) < 1e-8);
xi = 0:5; yi = xi.^2;
check('interp1 linear', abs(interp1(xi, yi, 2.5) - 6.5) < 1e-12);
check('interp1 spline reproduces a parabola', abs(interp1(xi, yi, 2.5, 'spline') - 6.25) < 1e-9);
check('interp1 outside range is NaN', isnan(interp1(xi, yi, 9)));
p = polyfit(xi, yi, 2);
check('polyfit recovers coefficients', norm(p - [1 0 0]) < 1e-9);
check('polyval', abs(polyval([1 2 3], 2) - 11) < 1e-12);
r = roots([1 -6 11 -6]);
check('roots of (x-1)(x-2)(x-3)', norm(sort(r) - [1; 2; 3]) < 1e-9);
check('conv/deconv', isequal(conv([1 1], [1 -1]), [1 0 -1]) && isequal(deconv([1 0 -1], [1 1]), [1 -1]));
check('polyder/polyint', isequal(polyder([1 2 3]), [2 2]) && abs(polyint([3 2 1])(end - 1) - 1) < 1e-12);
pp = spline(xi, yi);
check('spline/ppval', abs(ppval(pp, 3.5) - 12.25) < 1e-9);
% simple Newton iteration written as a loop
g = @(x) x^2 - 2; dg = @(x) 2*x;
xn = 1;
for k = 1:30, xn = xn - g(xn)/dg(xn); end
check('Newton sqrt(2)', abs(xn - sqrt(2)) < 1e-14);
% explicit Euler vs exact, error shrinks with the step
errs = zeros(1, 3);
for j = 1:3
    h = 0.1/2^(j-1); yv = 1;
    for k = 1:round(1/h), yv = yv + h*(-yv); end
    errs(j) = abs(yv - exp(-1));
end
check('Euler error halves with the step', errs(2) < 0.6*errs(1) && errs(3) < 0.6*errs(2));
% a plot of the oscillator and the Lotka-Volterra orbit
figure; plot(t, y(:, 1)); title('integrate cos'); grid on;
figure; plot(zl(:, 1), zl(:, 2)); xlabel('prey'); ylabel('predator'); title('Lotka-Volterra orbit'); grid on;
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
