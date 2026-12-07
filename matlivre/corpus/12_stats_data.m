% Statistics and data handling.
x = [2 4 4 4 5 5 7 9];
check('mean/median/mode', mean(x) == 5 && median(x) == 4.5 && mode(x) == 4);
check('std (sample) and var', abs(std(x) - 2.13808993529939) < 1e-12 && abs(var(x) - 32/7) < 1e-12);
check('std population', abs(std(x, 1) - 2) < 1e-12);
check('min max range', min(x) == 2 && max(x) == 9 && max(x) - min(x) == 7);
a = [1 2 3 4 5]; b = [2 4 5 4 5];
R = corrcoef(a, b);
check('corrcoef', abs(R(1, 2) - 0.774596669241483) < 1e-12);
C = cov(a, b);
check('cov', abs(C(1, 2) - 1.5) < 1e-12);
check('prctile/median agree', abs(prctile(x, 50) - 4.5) < 1e-12);
[counts, edges] = histcounts([1 2 2 3 3 3], [0.5 1.5 2.5 3.5]);
check('histcounts', isequal(counts, [1 2 3]));
check('accumarray', isequal(accumarray([1; 2; 1; 3], [10; 20; 30; 40]), [40; 20; 40]));
check('cumsum along dimension', isequal(cumsum([1 2; 3 4], 2), [1 3; 3 7]));
M = [3 1; 1 2; 2 9];
check('sortrows', isequal(sortrows(M, 1), [1 2; 2 9; 3 1]) && isequal(sortrows(M, -2), [2 9; 1 2; 3 1]));
check('mean of columns and rows', isequal(mean([1 2; 3 4]), [2 3]) && isequal(mean([1 2; 3 4], 2), [1.5; 3.5]));
check('sum with dimension', isequal(sum([1 2; 3 4], 1), [4 6]));
check('meshgrid/ndgrid shapes', isequal(size(meshgrid(1:3, 1:2)), [2 3]) && isequal(size(ndgrid(1:3, 1:2)), [3 2]));
check('linspace/logspace', isequal(linspace(0, 1, 5), [0 0.25 0.5 0.75 1]) && abs(logspace(0, 2, 3)(2) - 10) < 1e-12);
check('diff and gradient', isequal(diff([1 4 9 16]), [3 5 7]) && abs(gradient([1 4 9 16])(2) - 4) < 1e-12);
check('fliplr/flipud/rot90', isequal(flipud([1; 2]), [2; 1]) && isequal(rot90([1 2]), [2; 1]));
check('triu/tril/diag', isequal(triu([1 2; 3 4]), [1 2; 0 4]) && isequal(diag([1 2]), [1 0; 0 2]));
check('histc-style bin by floor', isequal(accumarray(floor([0.2 0.7 1.1 1.9 2.5]') + 1, 1), [2; 2; 1]));
check('normalisation (zscore by hand)', abs(mean((x - mean(x))/std(x))) < 1e-12);
check('cummax/cummin', isequal(cummax([1 3 2 5 4]), [1 3 3 5 5]) && isequal(cummin([5 3 4 1 2]), [5 3 3 1 1]));
check('movmean', abs(movmean([1 2 3 4 5], 3)(3) - 3) < 1e-12);
check('isoutlier by rule', sum(abs(x - mean(x)) > 2*std(x)) == 0);
check('randperm is a permutation', isequal(sort(randperm(10)), 1:10));
check('histogram of uniform data is roughly flat', max(histcounts(rand(1, 20000), 10)) < 2400);
check('normal samples have mean near zero', abs(mean(randn(1, 20000))) < 0.05);
check('trapezoid area of a table', abs(trapz([0 1 2], [0 1 4]) - 3) < 1e-12);
figure; histogram(randn(1, 2000), 30); title('Normal samples');
figure; boxplot_like = [min(x) median(x) max(x)]; bar(boxplot_like); title('min, median, max');
figure; plot(sort(x), (1:numel(x))/numel(x), 'o-'); title('Empirical CDF'); grid on;
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
