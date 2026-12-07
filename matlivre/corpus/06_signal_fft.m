% Signals: FFT, filtering, convolution, windows and a spectrum plot.
fs = 1000; t = (0:fs-1)/fs;
x = sin(2*pi*50*t) + 0.5*sin(2*pi*120*t);
X = fft(x);
amp = abs(X(1:fs/2))/(fs/2);
[~, i1] = max(amp);
check('fft finds the 50 Hz peak', i1 - 1 == 50);
check('fft amplitude of the 50 Hz line', abs(amp(51) - 1) < 1e-9);
check('fft amplitude of the 120 Hz line', abs(amp(121) - 0.5) < 1e-9);
check('ifft inverts fft', norm(real(ifft(X)) - x) < 1e-10);
check('Parseval', abs(sum(x.^2) - sum(abs(X).^2)/fs) < 1e-8);
check('fft of an impulse is flat', all(abs(fft([1 0 0 0 0 0 0 0]) - 1) < 1e-12));
y = filter(ones(1, 5)/5, 1, x);
check('moving average removes the fast line', std(y(100:end)) < std(x));
check('filter with an IIR section', abs(filter(1, [1 -0.5], [1 0 0 0])(4) - 0.125) < 1e-12);
c = conv(x(1:10), [1 1 1]);
check('conv length', numel(c) == 12);
check('conv equals polynomial product', isequal(conv([1 2 3], [4 5]), [4 13 22 15]));
n = 0:255;
w = 0.5 - 0.5*cos(2*pi*n/255);
check('hann-style window peaks at the middle', abs(max(w) - 1) < 1e-3 && w(1) < 1e-12);
z = x + 0.3*randn(size(x)); %#ok<NASGU>
z = x + 0.3*sin(2*pi*333*t);
Z = fft(z);
check('noise line found at 333 Hz', abs(abs(Z(334))/(fs/2) - 0.3) < 1e-9);
check('cumsum and diff are inverse', norm(diff(cumsum(x)) - x(2:end)) < 1e-12);
check('xcorr-style peak by direct sum', abs(sum(x .* x) - max(arrayfun(@(k) sum(x(1:end-k) .* x(1+k:end)), 0:5))) < 1e-9);
rms = sqrt(mean(x.^2));
check('rms of the two-tone signal', abs(rms - sqrt(0.5 + 0.125)) < 1e-9);
figure;
subplot(2, 1, 1);
plot(t(1:200), x(1:200), 'b-'); hold on; plot(t(1:200), y(1:200), 'r-');
title('Signal and moving average'); xlabel('t (s)'); ylabel('x'); legend('signal', 'filtered'); grid on;
subplot(2, 1, 2);
f = (0:fs/2-1);
plot(f, amp, 'k-'); xlim([0 200]);
title('Amplitude spectrum'); xlabel('f (Hz)'); ylabel('|X|'); grid on;
function check(name, ok)
    if ok, fprintf('PASS: %s\n', name); else, fprintf('FAIL: %s\n', name); end
end
