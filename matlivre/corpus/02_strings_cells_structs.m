% Strings, cell arrays, structs and containers.Map.
s = 'The quick brown fox jumps over the lazy dog';
words = strsplit(s, ' ');
check('strsplit count', numel(words) == 9);
check('strjoin round trip', strcmp(strjoin(words, ' '), s));
check('upper', strcmp(upper('abc'), 'ABC'));
check('strrep', strcmp(strrep(s, 'quick', 'slow'), 'The slow brown fox jumps over the lazy dog'));
check('regexprep digits', strcmp(regexprep('a1b22c333', '\d+', '#'), 'a#b#c#'));
check('sprintf padding', strcmp(sprintf('%05.1f|%-4d|%s', 3.14159, 7, 'ok'), '003.1|7   |ok'));
check('num2str', strcmp(num2str(pi, 8), '3.1415927'));
check('mat2str', strcmp(mat2str([1 2; 3 4]), '[1 2;3 4]'));
check('strtrim', strcmp(strtrim(sprintf('  hi \t')), 'hi'));
check('strcmpi', strcmpi('Hello', 'hELLO'));
check('strfind', isequal(strfind('abcabc', 'bc'), [2 5]));
check('fliplr string', strcmp(fliplr('abc'), 'cba'));
check('str2double', abs(str2double('2.5e3') - 2500) < 1e-12);
lens = cellfun(@length, words);
check('cellfun lengths', isequal(lens, [3 5 5 3 5 4 3 4 3]));
up = cellfun(@upper, words, 'UniformOutput', false);
check('cellfun UniformOutput false', strcmp(up{2}, 'QUICK'));
[sorted, idx] = sort(lower(words));
check('sort cellstr', strcmp(sorted{1}, 'brown'));
check('unique cellstr', numel(unique({'a', 'b', 'a', 'c', 'b'})) == 3);
check('ismember cellstr', ismember('fox', words) && ~ismember('cat', words));
% structs
p.name = 'Beam B1'; p.L = 6; p.loads = [10 20 30];
check('struct fields', isfield(p, 'L') && ~isfield(p, 'E'));
p.E = 200e9;
check('fieldnames', numel(fieldnames(p)) == 4);
people(1).n = 'a'; people(2).n = 'bb'; people(3).n = 'ccc';
check('struct array', numel(people) == 3 && numel(people(3).n) == 3);
total = 0;
for k = 1:numel(people), total = total + numel(people(k).n); end
check('loop over struct array', total == 6);
q = struct('x', {1, 2, 3});
check('struct() with cell input', numel(q) == 3 && q(2).x == 2);
r = rmfield(p, 'loads');
check('rmfield', ~isfield(r, 'loads'));
% containers.Map
m = containers.Map();
m('steel') = 200; m('alu') = 70; m('timber') = 11;
check('Map count', m.Count == 3);
check('Map lookup', m('alu') == 70);
check('Map isKey', isKey(m, 'steel') && ~isKey(m, 'glass'));
k = keys(m);
check('Map keys sorted', strcmp(k{1}, 'alu'));
v = cell2mat(values(m));
check('Map values', sum(v) == 281);
% cells
c = {1, 'two', [3 4 5], {6}};
check('cell classes', ischar(c{2}) && isnumeric(c{3}) && iscell(c{4}));
check('cell indexing', c{3}(2) == 4);
c(2) = [];
check('delete cell', numel(c) == 3);
n = num2cell([1 2 3]);
check('num2cell/cell2mat', isequal(cell2mat(n), [1 2 3]));
check('isempty and numel on strings', isempty('') && numel('abc') == 3);
check('int2str/char arithmetic', strcmp(char('a' + 1), 'b') && strcmp(int2str(2.7), '3'));
check('regexp tokens', strcmp(regexp('key=value', '(\w+)=(\w+)', 'tokens', 'once'){2}, 'value'));
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
