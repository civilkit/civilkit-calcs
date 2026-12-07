# MatLivre corpus: results

Thirteen MATLAB programs that push the engine, each checking its own answers against known results (analytical values, identities,
residuals). They are run two ways:

- `node corpus/run_corpus.js` runs them in the engine as built for the browser (wasm, run in Node).
- `web/e2e/matlab-corpus-check.mjs` opens each one in the app as a MATLAB worksheet and checks that the
  results are shown, no error line appears, and every figure is drawn (inline SVG, or Plotly for surfaces, images, contours and 3-D).

There is no MATLAB or Octave on the machine, so the expected values come from mathematics, not from another engine's output.
A PASS line means the engine agreed with a value known to be right; it does not mean the engine matches MATLAB in every case.

| File | What it covers | Checks |
|---|---|---|
| 01_linear_algebra | lu, qr, chol, eig, svd, inv, pinv, det, rank, null, kron, norms, least squares, a 200-unknown tridiagonal solve | 21 |
| 02_strings_cells_structs | strsplit/strjoin/regexprep/sprintf/num2str/mat2str, cellfun, sort/unique/ismember on cells, structs and struct arrays, containers.Map | 36 |
| 03_functions_recursion | recursion (fib, Ackermann, Hanoi), closures, composition, varargin/nargin/nargout, local functions, handles, feval, str2func | 22 |
| 04_control_flow_numbers | for/while/continue/break, switch on strings and cells, try/catch with identifiers, primes/factor/gcd/lcm, bit operations, integer types, indexing | 34 |
| 05_ode_optimization | ode45/ode23, odeset, fzero, fminsearch (Rosenbrock), fminbnd, integral/quad/integral2/trapz, interp1, spline, polyfit, roots, conv | 27 + 2 figures |
| 06_signal_fft | fft/ifft, Parseval, filter (FIR and IIR), conv, a spectrum plot with subplots | 15 + 1 figure |
| 07_plots_2d | line styles, markers, subplot grids, bar, stairs, stem, errorbar, scatter, area, semilogy, loglog, histogram, xline/yline, text, axis limits | 12 figures |
| 08_plots_3d | surf, mesh, contour, contourf, plot3, scatter3, imagesc, image, quiver, pcolor, subplots with surfaces, paraboloid, view | 13 figures |
| 09_simulation_heavy | Monte Carlo pi (200k points), prime sieve to 1e6, 400x400 products, inverse of 300x300, sort of 500k, game of life, Mandelbrot, a 300000-step loop | 11 + 2 figures |
| 10_structural_truss_beam | a 2-D truss by the direct stiffness method, beam deflection by finite differences, modes of a shear frame, moment, deflection and truss plots | 10 + 2 figures |
| 11_symbolic | diff, int, solve, subs, expand, simplify, limit, taylor, hessian, jacobian, vpa | 20 of 21 |
| 12_stats_data | mean/median/mode/std/var, corrcoef, cov, histcounts, accumarray, sortrows, cumulative functions, movmean, random numbers, three plots | 27 + 3 figures |
| 13_feature_probe | 53 probes of features students and engineers reach for; reports SUPPORTED or UNSUPPORTED for each | 47 supported, 6 not |

Result of the last run: 225 checks pass, 1 fails (below), 13 files run without an engine error, 39 figures made.

## What does not work (found by this corpus)

- Symbolic definite integral to infinity: `int(exp(-x), x, 0, Inf)` returns no result.
- `int64` values beyond 2^53 lose precision (they are held as doubles).
- `classdef` (object-oriented MATLAB) is not supported.
- Files: `save`, `load`, `matfile`, `fopen` and `fprintf` to a file do not work in the browser (there is no file system). An in-memory
  layer for attached files is the next planned piece.
- `fminunc` (Optimization Toolbox) and `del2` are missing.
- Polar plots, filled patches and regions are not drawn.
- Speed: the engine's loop compiler is native only. In the browser, plain loops run at interpreter speed (a 2-million-step scalar loop
  takes about 1.5 s here); vectorised and matrix work is fast.

## Bugs this corpus found and fixed

- Reading the clock (`now`, `datetime('now')`, `clock`) crashed the whole engine in the browser (a panic from the system clock);
  fixed by asking the page's JavaScript Date for the time-zone offset.
- A panic left the engine unusable for the rest of the session; the worker now starts a fresh instance after one.
- Opening a `.m` file, or typing, turned `==` into the Calcpad sign `≡` and `&&` into `∧`; the app now leaves `#matlab` and
  `#python` blocks alone.
