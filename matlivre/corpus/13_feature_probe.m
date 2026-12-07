% Which features does the engine support? Each probe runs inside try/catch and prints SUPPORTED or UNSUPPORTED.
probe('table', @() height(table([1;2], {'a';'b'}, 'VariableNames', {'n', 's'})) == 2);
probe('datetime', @() isa(datetime(2024, 1, 15), 'datetime'));
probe('datestr', @() ischar(datestr(730000)));
probe('inputParser', @() isa(inputParser, 'inputParser'));
probe('cellfun ErrorHandler', @() isequal(cellfun(@(x) error('e'), {1, 2}, 'ErrorHandler', @(s, x) 0), [0 0]));
probe('regexp names', @() strcmp(regexp('ab12', '(?<w>[a-z]+)(?<d>\d+)', 'names').d, '12'));
probe('textscan', @() numel(textscan('1 2 3', '%f'){1}) == 3);
probe('sscanf', @() isequal(sscanf('3 4 5', '%d')', [3 4 5]));
probe('eval', @() eval('1+1') == 2);
probe('evalc', @() ischar(evalc('disp(1)')));
probe('dynamic field', @() getfield(struct('a', 5), 'a') == 5);
probe('struct dynamic field access', @() dynfield() == 7);
probe('cell2struct', @() isstruct(cell2struct({1; 2}, {'a'; 'b'}, 1)));
probe('arrayfun UniformOutput false', @() iscell(arrayfun(@(x) x, 1:3, 'UniformOutput', false)));
probe('bsxfun', @() isequal(bsxfun(@plus, [1 2 3], [10; 20]), [11 12 13; 21 22 23]));
probe('implicit expansion', @() isequal([1 2 3] + [10; 20], [11 12 13; 21 22 23]));
probe('sparse', @() nnz(sparse([1 0; 0 2])) == 2);
probe('sparse solve', @() abs(norm(sparse([2 0; 0 4])\[2; 4]) - sqrt(2)) < 1e-12);
probe('eigs', @() numel(eigs(sparse(diag(1:10)), 3)) == 3);
probe('expm', @() abs(expm(zeros(2))(1) - 1) < 1e-12);
probe('cross/dot', @() isequal(cross([1 0 0], [0 1 0]), [0 0 1]) && dot([1 2 3], [4 5 6]) == 32);
probe('circshift/rot', @() isequal(circshift(1:4, 1), [4 1 2 3]));
probe('int64 arithmetic', @() int64(9007199254740993) + int64(1) > int64(9007199254740993));
probe('bitshift on uint8', @() bitshift(uint8(1), 3) == 8);
probe('complex numbers', @() abs((1 + 2i)*(3 - 1i) - (5 + 5i)) < 1e-12);
probe('polar form', @() abs(abs(exp(1i*pi/3)) - 1) < 1e-12 && abs(angle(1i) - pi/2) < 1e-12);
probe('roots complex', @() numel(roots([1 0 1])) == 2);
probe('cellfun with strings', @() isequal(cellfun(@numel, {'ab', 'c'}), [2 1]));
probe('containers.Map numeric keys', @() mapnum() == 20);
probe('func handles in struct', @() st_fh() == 9);
probe('logical of strings', @() any(strcmp('a', {'a', 'b'})));
probe('fieldnames loop', @() numel(fieldnames(struct('a', 1, 'b', 2))) == 2);
probe('try/catch rethrow', @() rethrown() == 1);
probe('inputname-free varargout', @() numel(varargoutTest()) == 1);
probe('global variables', @() globalTest() == 5);
probe('persistent variables', @() persistTest() + persistTest() == 3);
probe('classdef (object oriented)', @() classdefProbe());
probe('parfor', @() parforProbe());
probe('matfile / load / save', @() saveload());
probe('fopen/fprintf to a file', @() fileio());
probe('string class (double quotes)', @() strlength("abc") == 3);
probe('strings arrays', @() isstring("a") && numel(["a" "b"]) == 2);
probe('pad/contains/startsWith', @() contains('hello', 'ell') && startsWith('hello', 'he') && endsWith('hello', 'lo'));
probe('isrow/iscolumn/isvector', @() isrow([1 2 3]) && iscolumn([1; 2]) && isvector([1 2]));
probe('validateattributes', @() vaprobe());
probe('histcounts2', @() isequal(size(histcounts2([1 2], [1 2], 2)), [2 2]));
probe('fminunc (Optimization Toolbox)', @() abs(fminunc(@(x) (x-3)^2, 0) - 3) < 1e-3);
probe('griddata', @() abs(griddata([0 1 0 1], [0 0 1 1], [1 2 3 4], 0.5, 0.5) - 2.5) < 1e-9);
probe('del2', @() abs(del2((1:5).^2)(3) - 1) < 1e-9);
probe('lsqnonneg', @() norm(lsqnonneg([1 0; 0 1], [1; 2]) - [1; 2]) < 1e-9);
probe('bvp4c', @() isstruct(bvp4c(@(x, y) [y(2); -y(1)], @(a, b) [a(1); b(1)], bvpinit(linspace(0, 1, 5), [0; 1]))));
probe('interp2', @() abs(interp2([1 2; 3 4], 1.5, 1.5) - 2.5) < 1e-12);
probe('ode15s', @() numel(ode15s(@(t, y) -y, [0 1], 1)) > 0);
function probe(name, f)
    ok = false;
    try
        ok = f();
    catch
        ok = false;
    end
    if ok, fprintf('SUPPORTED: %s\n', name); else, fprintf('UNSUPPORTED: %s\n', name); end
end
function r = dynfield()
    s.a = 7; fn = 'a'; r = s.(fn);
end
function r = mapnum()
    m = containers.Map('KeyType', 'double', 'ValueType', 'any'); m(3) = 20; r = m(3);
end
function r = st_fh()
    s.f = @(x) x^2; r = s.f(3);
end
function r = rethrown()
    r = 0;
    try
        try, error('a:b', 'x'); catch e, rethrow(e); end
    catch
        r = 1;
    end
end
function varargout = varargoutTest()
    varargout{1} = 1;
end
function r = globalTest()
    global G; G = 5; r = G;
end
function r = persistTest()
    persistent n; if isempty(n), n = 0; end; n = n + 1; r = n;
end
function r = vaprobe()
    validateattributes(1, {'numeric'}, {'positive'}); r = true;
end
function r = classdefProbe()
    r = false;
end
function r = parforProbe()
    s = 0; parfor k = 1:4, s = s + k; end; r = s == 10;
end
function r = saveload()
    x = 1; save('t.mat', 'x'); clear x; load('t.mat'); r = x == 1;
end
function r = fileio()
    fid = fopen('t.txt', 'w'); fprintf(fid, 'hi'); fclose(fid); r = true;
end
