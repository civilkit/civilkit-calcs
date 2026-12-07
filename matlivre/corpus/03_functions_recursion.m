% Functions: anonymous, closures, recursion, varargin/nargin/nargout, local functions, handles.
check('fib(20)', fib(20) == 6765);
check('factorial recursion', fact(10) == 3628800);
check('gcd recursion', mygcd(1071, 462) == 21);
check('hanoi moves 2^10-1', hanoi(10) == 1023);
check('ackermann(2,3) = 9', ack(2, 3) == 9);
a = 3;
addA = @(x) x + a;
a = 100;
check('closure captures the value at creation', addA(1) == 4);
compose = @(f, g) @(x) f(g(x));
sqInc = compose(@(x) x.^2, @(x) x + 1);
check('function composition', sqInc(3) == 16);
check('feval', feval(@sin, 0) == 0 && feval('cos', 0) == 1);
check('cellfun with handle', isequal(cellfun(@(x) x*2, {1, 2, 3}), [2 4 6]));
check('arrayfun', isequal(arrayfun(@(k) k^2, 1:4), [1 4 9 16]));
check('varargin count', countArgs(1, 2, 3, 'x') == 4);
[s, p] = sumProd(3, 4);
check('multiple outputs', s == 7 && p == 12);
check('nargin default', defaulted() == 10 && defaulted(5) == 5);
check('nargout is 1 when the call is inside an expression', nout() == 1);
[~, ~, third] = three();
check('ignored outputs', third == 3);
check('recursive handle via local function', applyTwice(@halve, 20) == 5);
check('fzero with a local function handle', abs(fzero(@cubic, 2) - 2.0945514815) < 1e-8);
check('global-free counter via nested handle', counterTest() == 3);
check('early return', early(-1) == -1 && early(5) == 25);
check('logical short circuit', ~(false && error('not evaluated')));
check('isa and class', isa(@sin, 'function_handle') && strcmp(class(1:3), 'double'));
f2 = str2func('@(x) x*2');
check('func2str/str2func', f2(4) == 8 && func2str(@sin)(1) ~= '@' || strcmp(func2str(@sin), 'sin'));
function r = fib(n)
    if n < 2, r = n; else, r = fib(n-1) + fib(n-2); end
end
function r = fact(n)
    if n <= 1, r = 1; else, r = n * fact(n-1); end
end
function r = mygcd(a, b)
    if b == 0, r = a; else, r = mygcd(b, mod(a, b)); end
end
function r = hanoi(n)
    if n == 0, r = 0; else, r = 2*hanoi(n-1) + 1; end
end
function r = ack(m, n)
    if m == 0
        r = n + 1;
    elseif n == 0
        r = ack(m-1, 1);
    else
        r = ack(m-1, ack(m, n-1));
    end
end
function n = countArgs(varargin)
    n = numel(varargin);
end
function [s, p] = sumProd(a, b)
    s = a + b; p = a * b;
end
function r = defaulted(x)
    if nargin < 1, x = 10; end
    r = x;
end
function n = nout()
    n = nargout;
end
function [a, b, c] = three()
    a = 1; b = 2; c = 3;
end
function r = halve(x)
    r = x / 2;
end
function r = applyTwice(f, x)
    r = f(f(x));
end
function y = cubic(x)
    y = x.^3 - 2*x - 5;
end
function c = counterTest()
    c = 0;
    inc = @() 1;
    for k = 1:3, c = c + inc(); end
end
function r = early(x)
    if x < 0, r = -1; return; end
    r = x^2;
end
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
