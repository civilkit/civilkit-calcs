% Control flow, error handling, integer and number-theory functions, indexing.
n = 0;
for k = 1:100
    if mod(k, 3) == 0, continue; end
    if k > 50, break; end
    n = n + 1;
end
check('for with continue and break', n == 34);
count = 0; v = 27;
while v ~= 1
    if mod(v, 2) == 0, v = v/2; else, v = 3*v + 1; end
    count = count + 1;
end
check('Collatz steps for 27', count == 111);
check('switch on strings', classify('beam') == 1 && classify('column') == 2 && classify('x') == 0);
check('switch with cell case', classify('slab') == 3);
try
    error('Beam:tooLong', 'span %d is too long', 99);
catch err
    check('try/catch identifier', strcmp(err.identifier, 'Beam:tooLong'));
    check('try/catch message', strcmp(err.message, 'span 99 is too long'));
end
try
    x = [1 2 3]; y = x(5);
catch e2
    check('index out of bounds is caught', ~isempty(e2.message));
end
ok = true;
try, undefined_thing_xyz(1); catch, ok = false; end
check('undefined function is caught', ~ok);
check('primes', isequal(primes(30), [2 3 5 7 11 13 17 19 23 29]));
check('isprime', isprime(97) && ~isprime(91));
check('factor', isequal(factor(360), [2 2 2 3 3 5]));
check('gcd/lcm', gcd(48, 18) == 6 && lcm(4, 6) == 12);
check('mod/rem with negatives', mod(-7, 3) == 2 && rem(-7, 3) == -1);
check('bit ops', bitand(12, 10) == 8 && bitor(12, 10) == 14 && bitxor(12, 10) == 6 && bitshift(1, 4) == 16);
check('floor ceil round fix', floor(-2.5) == -3 && ceil(-2.5) == -2 && round(2.5) == 3 && fix(-2.5) == -2);
check('nchoosek', nchoosek(10, 3) == 120);
check('cumsum cumprod', isequal(cumsum(1:5), [1 3 6 10 15]) && isequal(cumprod(1:5), [1 2 6 24 120]));
a = 1:10;
check('logical indexing', isequal(a(a > 7), [8 9 10]));
check('find with count', isequal(find(a > 3, 2), [4 5]));
check('any all', any(a == 5) && ~all(a > 1));
a(a > 8) = 0;
check('assignment by mask', isequal(a(9:10), [0 0]));
M = reshape(1:12, 3, 4);
check('reshape and end indexing', M(end, end) == 12 && M(2, :)(end) == 11);
check('colon deletion', numel(M(:, [1 3])) == 6);
M(:, 2) = [];
check('delete column', size(M, 2) == 3);
check('sort descend', isequal(sort([3 1 2], 'descend'), [3 2 1]));
[~, i] = max([4 9 2]);
check('max index', i == 2);
check('unique with counts', isequal(unique([3 1 1 2 3 3]), [1 2 3]));
check('cat and repmat', isequal(size(repmat([1 2], 3, 2)), [3 4]) && isequal(cat(1, [1 2], [3 4]), [1 2; 3 4]));
check('int types saturate', int8(200) == 127 && uint8(-5) == 0 && class(int16(5) + 1) == "int16");
check('integer division rounds', int32(7) / int32(2) == 4);
check('double precision', abs(0.1 + 0.2 - 0.3) < eps && eps < 3e-16);
check('NaN and Inf', isnan(0/0) && isinf(1/0) && ~(NaN == NaN));
check('ternary via ifelse idiom', 3 * (5 > 2) + 4 * ~(5 > 2) == 3);
x = 0;
do_work = true;
while do_work
    x = x + 1;
    do_work = x < 5;
end
check('while flag', x == 5);
function c = classify(s)
    switch s
        case 'beam'
            c = 1;
        case 'column'
            c = 2;
        case {'slab', 'plate'}
            c = 3;
        otherwise
            c = 0;
    end
end
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
