% Structural analysis: a 2-D truss by the direct stiffness method, a beam by finite differences, modes by an eigenproblem.
% Truss: 4 nodes, 5 members (a rectangle with one diagonal), pin at node 1, roller at node 2, load at node 3.
E = 200e9; A = 0.002;                          % Pa, m^2
nodes = [0 0; 4 0; 4 3; 0 3];                  % m
mem = [1 2; 2 3; 3 4; 4 1; 1 3];
ndof = 2*size(nodes, 1);
K = zeros(ndof);
for e = 1:size(mem, 1)
    i = mem(e, 1); j = mem(e, 2);
    d = nodes(j, :) - nodes(i, :);
    L = norm(d); c = d(1)/L; s = d(2)/L;
    k = E*A/L * [c*c c*s -c*c -c*s; c*s s*s -c*s -s*s; -c*c -c*s c*c c*s; -c*s -s*s c*s s*s];
    dof = [2*i-1 2*i 2*j-1 2*j];
    K(dof, dof) = K(dof, dof) + k;
end
F = zeros(ndof, 1); F(2*3) = -50e3;            % 50 kN down at node 3
fixed = [1 2 4];                               % ux1, uy1, uy2
free = setdiff(1:ndof, fixed);
u = zeros(ndof, 1);
u(free) = K(free, free) \ F(free);
R = K*u - F;
check('truss: vertical reactions sum to the 50 kN load', abs(R(2) + R(4) - 50e3) < 1);
check('truss: the horizontal reaction cancels', abs(R(1)) < 1e-6);
check('truss: node 3 moves down', u(6) < 0);
force = zeros(size(mem, 1), 1);
for e = 1:size(mem, 1)
    i = mem(e, 1); j = mem(e, 2);
    d = nodes(j, :) - nodes(i, :); L = norm(d); c = d(1)/L; s = d(2)/L;
    force(e) = E*A/L * [-c -s c s] * u([2*i-1 2*i 2*j-1 2*j]);
end
% Tension positive. Members at node 3: member 2 (to node 2, straight down), member 3 (to node 4, to the left), member 5 (to node 1).
fx = -force(3) - force(5)*4/5;
fy = -force(2) - force(5)*3/5 - 50e3;
check('truss: node 3 horizontal equilibrium', abs(fx) < 1);
check('truss: node 3 vertical equilibrium with the 50 kN load', abs(fy) < 1);
check('truss: the vertical member 2-3 is in compression under the load', force(2) < 0);
% Beam by finite differences: simply supported, uniform load, EI constant. y'''' = w/EI
L = 6; w = 12e3; EI = 200e9*8e-5; n = 60; h = L/n;
x = (0:n)'*h;
Dm = zeros(n-1);
for i = 1:n-1
    Dm(i, i) = 6;
    if i > 1, Dm(i, i-1) = -4; end
    if i < n-1, Dm(i, i+1) = -4; end
    if i > 2, Dm(i, i-2) = 1; end
    if i < n-2, Dm(i, i+2) = 1; end
end
Dm(1, 1) = 5; Dm(n-1, n-1) = 5;               % image-point condition y'' = 0 at the supports
yint = (h^4/EI) * (Dm \ (w*ones(n-1, 1)));
ymid = yint(n/2);
exact = 5*w*L^4/(384*EI);
check('beam midspan deflection within 0.5% of 5wL^4/384EI', abs(ymid - exact)/exact < 0.005);
M = w*x.*(L - x)/2;
check('beam moment peak wL^2/8', abs(max(M) - w*L^2/8) < 1e-6);
% Modes of a 3-storey shear frame
m = 1200; k = 3.0e6;
Mm = diag([m m m]); Kk = k*[2 -1 0; -1 2 -1; 0 -1 1];
[V, D] = eig(Mm\Kk);
[lam, idx] = sort(diag(D)); f = sqrt(lam)/(2*pi);
check('frame first frequency near 3.54 Hz', abs(f(1) - 3.5415) < 1e-3);
check('frame modes are mass-orthogonal', abs(V(:, idx(1))'*Mm*V(:, idx(2))) < 1e-6*m);
figure;
subplot(1, 2, 1);
plot(x, M/1e3, 'r-', 'LineWidth', 1.5); title('Bending moment (kN m)'); xlabel('x (m)'); grid on;
subplot(1, 2, 2);
plot([0; x(2:end-1); L], [0; -yint; 0]*1e3, 'b-', 'LineWidth', 1.5); title('Deflection (mm)'); xlabel('x (m)'); grid on;
figure;
hold on;
for e = 1:size(mem, 1)
    p1 = nodes(mem(e, 1), :); p2 = nodes(mem(e, 2), :);
    plot([p1(1) p2(1)], [p1(2) p2(2)], 'k-');
    q1 = p1 + 200*u(2*mem(e, 1)-1:2*mem(e, 1))'; q2 = p2 + 200*u(2*mem(e, 2)-1:2*mem(e, 2))';
    plot([q1(1) q2(1)], [q1(2) q2(2)], 'r--');
end
axis equal; title('Truss (black) and deflected shape x200 (red)'); grid on;
hold off;
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
