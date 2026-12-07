% Linear algebra: factorisations, solves, norms, conditioning. Each check compares with a known answer.
A = [4 -2 1; -2 4 -2; 1 -2 4];
b = [11; -16; 17];
x = A\b;
check('solve A x = b', norm(A*x - b) < 1e-10);
[L, U, P] = lu(A);
check('lu: P*A = L*U', norm(P*A - L*U) < 1e-12);
[Q, R] = qr(A);
check('qr: A = Q*R', norm(A - Q*R) < 1e-12);
check('qr: Q orthogonal', norm(Q'*Q - eye(3)) < 1e-12);
C = chol(A);
check('chol: A = C''*C', norm(C'*C - A) < 1e-12);
[V, D] = eig(A);
check('eig: A V = V D', norm(A*V - V*D) < 1e-10);
check('eig: sum of eigenvalues = trace', abs(sum(diag(D)) - trace(A)) < 1e-10);
check('eig: product of eigenvalues = det', abs(prod(diag(D)) - det(A)) < 1e-9);
s = svd(A);
check('svd: largest singular value = 2-norm', abs(s(1) - norm(A)) < 1e-10);
check('inv: A*inv(A) = I', norm(A*inv(A) - eye(3)) < 1e-10);
check('pinv of a square invertible matrix = inv', norm(pinv(A) - inv(A)) < 1e-9);
H = hilb(6);
check('hilb(6) condition number is large', cond(H) > 1e6);
check('det of hilb(3) = 1/2160', abs(det(hilb(3)) - 1/2160) < 1e-12);
M = magic(4);
check('rank of magic(4) is 3', rank(M) == 3);
check('trace of magic(4) = 34', trace(M) == 34);
N = null([1 1; 1 1]);
check('null space of [1 1;1 1] has dimension 1', size(N, 2) == 1);
% overdetermined least squares
t = (0:0.5:5)';
y = 3 + 2*t + 0.01*sin(7*t);
coef = [ones(size(t)) t] \ y;
check('least squares recovers the line', abs(coef(1) - 3) < 0.02 && abs(coef(2) - 2) < 0.01);
% kron, trace identities
K = kron(eye(2), [1 2; 3 4]);
check('kron size', isequal(size(K), [4 4]));
check('norm types', abs(norm([3 4]) - 5) < 1e-12 && norm([1 -2 3], 1) == 6 && norm([1 -2 3], Inf) == 3);
% tridiagonal system, n = 200
n = 200;
T = diag(2*ones(n,1)) - diag(ones(n-1,1), 1) - diag(ones(n-1,1), -1);
f = ones(n, 1);
u = T\f;
check('Poisson tridiagonal solve residual', norm(T*u - f) < 1e-8);
check('Poisson solution peak at the middle', abs(find(u == max(u)) - n/2) <= 1);
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
