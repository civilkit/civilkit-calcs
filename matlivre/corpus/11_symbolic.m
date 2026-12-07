% Symbolic maths: differentiation, integration, solving, substitution, series, limits.
syms x y a b
f = x^3*sin(x);
d1 = diff(f, x);
check('diff', double(subs(d1, x, 1)) - (3*sin(1) + cos(1)) < 1e-12 && abs(double(subs(d1, x, 1)) - (3*sin(1) + cos(1))) < 1e-12);
check('diff of a polynomial', isequal(simplify(diff(x^4 + 2*x, x) - (4*x^3 + 2)), sym(0)));
I1 = int(x^2, x);
check('indefinite integral', isequal(simplify(I1 - x^3/3), sym(0)));
check('definite integral', abs(double(int(sin(x), x, 0, pi)) - 2) < 1e-12);
check('integral of exp(-x) on 0..inf', abs(double(int(exp(-x), x, 0, Inf)) - 1) < 1e-12);
s = solve(x^2 - 5*x + 6 == 0, x);
check('solve quadratic', isequal(sort(double(s)), [2; 3]));
sol = solve(a*x + b == 0, x);
check('solve for a symbol', isequal(simplify(sol + b/a), sym(0)));
check('subs with a number', double(subs(x^2 + 1, x, 3)) == 10);
check('subs with an expression', isequal(simplify(subs(x^2, x, y + 1) - (y + 1)^2), sym(0)));
check('expand', isequal(simplify(expand((x + 1)^3) - (x^3 + 3*x^2 + 3*x + 1)), sym(0)));
check('factor', ~isempty(factor(x^2 - 1)));
check('simplify', isequal(simplify(sin(x)^2 + cos(x)^2), sym(1)));
check('limit sin(x)/x', double(limit(sin(x)/x, x, 0)) == 1);
check('limit at infinity', double(limit(1/x, x, Inf)) == 0);
t = taylor(exp(x), x, 'Order', 4);
check('taylor of exp', abs(double(subs(t, x, 0.1)) - (1 + 0.1 + 0.005 + 0.1^3/6)) < 1e-12);
check('beam equation by repeated integration', isequal(simplify(int(int(int(int(sym(12), x), x), x), x) - sym(12)*x^4/24), sym(0)));
H = hessian(x^2*y + y^3, [x y]);
check('hessian size', isequal(size(H), [2 2]));
J = jacobian([x*y; x + y], [x y]);
check('jacobian', isequal(size(J), [2 2]));
check('sym arithmetic stays exact', isequal(sym(1)/3 + sym(1)/6, sym(1)/2));
check('vpa', abs(double(vpa(pi, 20)) - pi) < 1e-15);
check('diff of a product', isequal(simplify(diff(x*exp(x), x) - (exp(x) + x*exp(x))), sym(0)));
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
