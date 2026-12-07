% Data files: write and read CSV, text, MAT and binary files, the way homework scripts do. In the browser the files live in an
% in-memory folder that attached library files are copied into before the run.
A = magic(4) + 0.5;
writematrix(A, 'magic.csv');
check('writematrix then readmatrix', isequal(readmatrix('magic.csv'), A));
check('csvread', isequal(csvread('magic.csv'), A));
dlmwrite('tab.txt', A, '\t');
check('dlmread tab', isequal(dlmread('tab.txt', '\t'), A));
check('exist file', exist('magic.csv', 'file') == 2);

fid = fopen('notes.txt', 'w');
check('fopen write', fid >= 3);
fprintf(fid, 'line one\nline two\n%d %d %d\n', 4, 5, 6);
fclose(fid);
fid = fopen('notes.txt', 'r');
l1 = fgetl(fid); l2 = fgetl(fid); nums = fscanf(fid, '%d');
fclose(fid);
check('fgetl lines', strcmp(l1, 'line one') && strcmp(l2, 'line two'));
check('fscanf numbers', isequal(nums(:)', [4 5 6]));
txt = fileread('notes.txt');
check('fileread', numel(strsplit(strtrim(txt), newline)) == 3);

fid = fopen('notes.txt', 'a'); fprintf(fid, 'appended\n'); fclose(fid);
check('append mode', contains(fileread('notes.txt'), 'appended'));

x = linspace(0, 1, 5)'; y = x.^2;
T = table(x, y);
writetable(T, 'xy.csv');
R = readtable('xy.csv');
check('writetable/readtable rows', height(R) == 5);
check('readtable values', max(abs(R.y - y)) < 1e-12);

v = [1.5 2.5 3.5]; s.name = 'beam'; s.L = 6;
save('work.mat', 'v', 's');
clear v s
load('work.mat');
check('save/load numeric', isequal(v, [1.5 2.5 3.5]));
check('save/load struct', strcmp(s.name, 'beam') && s.L == 6);
S = load('work.mat', 'v');
check('load to struct', isstruct(S) && isequal(S.v, [1.5 2.5 3.5]));

fid = fopen('raw.bin', 'w'); fwrite(fid, uint8(0:9)); fclose(fid);
fid = fopen('raw.bin', 'r'); b = fread(fid, Inf, 'uint8'); fclose(fid);
check('fwrite/fread bytes', isequal(b(:)', 0:9));
d = dir('*.csv');
check('dir lists csv files', numel(d) >= 2);
delete('tab.txt');
check('delete', exist('tab.txt', 'file') == 0);
mkdir('out'); writematrix([1 2 3], fullfile('out', 'r.csv'));
check('folders', isequal(readmatrix(fullfile('out', 'r.csv')), [1 2 3]));
check('missing file errors', ~tryread('nothere.csv'));

function ok = tryread(f)
    ok = true;
    try, readmatrix(f); catch, ok = false; end
end
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
