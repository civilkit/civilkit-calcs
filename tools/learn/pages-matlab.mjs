// Landing pages about MATLAB-language code in a sheet (builds with #matlab blocks, VITE_MATLAB=1). The engine behind them is an independent
// implementation and is not MATLAB; the pages say so and name the gaps. No number on them comes from a run (the page generator's
// engine does not run #matlab blocks), so they quote no results.

const SOFTWARE_NOTE = `<p>MATLAB is a trademark of The MathWorks, Inc. CivilKit Calcs is not made by, affiliated with or endorsed by The MathWorks. The name is used here only to say which language the code is written in.</p>`;

const CODE = `<pre><code>"Beam check
#matlab
L = 6; w = 12;
x = linspace(0, L, 61);
M = w*x.*(L - x)/2;
fprintf('Maximum moment %.2f kN m\\n', max(M));
plot(x, M); xlabel('x (m)'); ylabel('M (kN m)'); grid on
% export: L, w
#end matlab
"The Calcpad lines after the block use what it exported
Mmax = w*L^2/8|kN*m</code></pre>`;

export const matlabPages = [
    {
        slug: 'free-matlab-online',
        label: 'Free MATLAB online',
        group: 'guide',
        title: 'Free MATLAB-language code in your browser, no licence',
        description: 'Run MATLAB-language scripts for free in a browser or the desktop app. Open source, no licence or account, with units and plots. Not MATLAB; see what it covers.',
        h1: 'Free MATLAB-language code in your browser',
        schema: ['software'],
        openOnly: true, // a worksheet sample, not a sheet sample: no embed frame
        open: 'matlab-simply-supported-beam',
        related: ['run-matlab-code-online', 'matlab-alternative-for-engineers', 'matlab-homework-and-m-files', 'engineering-calculations-with-units'],
        runs: {},
        lead: `<p>If you need to run a MATLAB-language script and do not have a licence, CivilKit Calcs runs one for free. Write the code in a <code>#matlab</code> block or open a <code>.m</code> file, and it runs in your browser or in the desktop app. There is nothing to buy, no account to make, and nothing is uploaded.</p>
<p>It is not MATLAB. It is an independent, open source implementation of the language, so it runs a large part of the core language and the numerical functions, not every toolbox. This page says who it suits and who should stay with MATLAB.</p>`,
        sections: [
            ['What you get for free', `<ul>
<li>The core MATLAB language: matrices, indexing, control flow, functions, cell arrays, structs and strings.</li>
<li>Linear algebra, differential equations, interpolation, FFT, statistics and optimisation functions that engineers use most.</li>
<li>Plots drawn in the sheet, with 3-D surfaces you can rotate.</li>
<li>Reading and writing of CSV, text and MAT files, kept with the worksheet.</li>
<li>A calculation sheet around the code: values pass to lines with units, and the result exports to Word, Excel or PDF.</li>
</ul>`],
            ['How to start', `<ol>
<li><a href="/calcs/">Open Calcs</a> in your browser, or <a href="/calcs/download/">download the desktop app</a>.</li>
<li>Start a block with <code>#matlab</code> and end it with <code>#end matlab</code>, or open a <code>.m</code> file.</li>
<li>Write or paste your script. It runs in the page.</li>
</ol>
${CODE}`],
            ['Who it suits', `<ul>
<li>Students and teachers who want to run course scripts without a licence. Check your course rules, and run the final script in MATLAB or Octave before you submit; <a href="/calcs/learn/matlab-homework-and-m-files/">saving a project</a> writes the files for that.</li>
<li>Engineers who use MATLAB for calculations and plots and want them in a reportable sheet with units.</li>
<li>Anyone who needs to open and run someone else's <code>.m</code> script on a machine without MATLAB.</li>
</ul>`],
            ['Who should stay with MATLAB', `<ul>
<li>Work that depends on Simulink, toolboxes, apps or <code>classdef</code> objects, which are not here.</li>
<li>Heavy loops over big arrays: this runs at browser speed, slower than desktop MATLAB for non-vectorised code.</li>
<li>Anything where bit-for-bit identical results to MATLAB are required. Compare results on your own script first.</li>
</ul>
<p>The longer account of what runs and what does not is on <a href="/calcs/learn/run-matlab-code-online/">Run MATLAB code online</a>, and <a href="/calcs/learn/matlab-alternative-for-engineers/">the alternative page</a> compares it with MATLAB and Octave.</p>
${SOFTWARE_NOTE}`],
        ],
        faq: [
            ['Is it really free?', 'Yes. CivilKit Calcs is open source under the MIT licence. There is no licence fee, account or limit on use, in the browser or the desktop app.'],
            ['Is this MATLAB?', 'No. It is an independent engine that runs MATLAB-language code. It is not made by or connected to The MathWorks, and it does not include MATLAB toolboxes or Simulink.'],
            ['Do I need to install anything?', 'No. It runs in a browser tab. A desktop app for Windows, macOS and Linux is also available if you prefer one.'],
            ['Is my code sent to a server?', 'No. The engine runs as WebAssembly on your own machine, so your code and data stay with you.'],
            ['Can I run my existing .m files?', 'Many will run. Open the file and the errors name any function or feature that is missing, so you can see quickly whether yours is in scope.'],
        ],
        steps: null,
    },
    {
        slug: 'run-matlab-code-online',
        label: 'Run MATLAB code online',
        group: 'guide',
        title: 'Run MATLAB code online, free, in your browser',
        description: 'Run MATLAB-language code in a browser tab with plots, open .m files, and keep your data files with the worksheet. No install, no upload, no licence.',
        h1: 'Run MATLAB code online, free, in your browser',
        schema: ['software'],
        openOnly: true, // a worksheet sample, not a sheet sample: no embed frame
        open: 'matlab-simply-supported-beam',
        related: ['matlab-alternative-for-engineers', 'matlab-homework-and-m-files', 'engineering-calculations-with-units', 'export-calculations-to-word-excel-pdf'],
        runs: {},
        lead: `<p>CivilKit Calcs can run code written in the MATLAB language inside a calculation sheet. Open a <code>.m</code> file, or write a <code>#matlab</code> block, and it runs in the page: no install, no account, and nothing is sent to a server. It prints, draws its plots in the sheet, and passes chosen values to the calculation lines below it, with units.</p>
<p>It is not MATLAB. It is an independent implementation of the language that runs as WebAssembly in your browser, and it covers a large part of the core language and the numerical functions engineers use. This page says what it does and where it stops, so you can try a script before you rely on it.</p>`,
        sections: [
            ['Try it in a minute', `<p>Use <strong>Open this sheet in Calcs</strong> on this page for a worked beam example, or start from a blank sheet and write:</p>
${CODE}
<p>The block prints its result, draws the moment curve where the <code>plot</code> call is, and hands <code>L</code> and <code>w</code> to the lines after it. Those lines are ordinary calculation lines: they take units, appear in the report, and can be exported to Word, Excel or PDF.</p>`],
            ['Open a .m file you already have', `<p>Use <strong>File, Open</strong>, or drop a <code>.m</code> file on the page. A script opens as a worksheet holding its code in a block. A file that starts with <code>function</code> goes into the file library, and any block that calls that function uses it, along with the functions that one calls. If a function is missing the error names the file to add.</p>`],
            ['Data files stay with the worksheet', `<p>Add a CSV or text file to the library and read it by name: <code>readmatrix('loads.csv')</code>, <code>readtable</code>, <code>fopen</code> and <code>fgetl</code>, <code>load</code> and <code>save</code> for MAT files all work, and a file one block writes can be read by the next. <strong>Save with its files</strong> makes one <code>.cpz</code> file with the worksheet and its data, which opens here again with everything in place.</p>`],
            ['Plots', `<p>Line, scatter, bar, stairs, area, stem, error-bar and histogram plots, with legends, titles, labels, log axes and subplots, draw as pictures that print with the report. Surfaces, 3-D lines, images, contours and quiver plots are interactive charts you can rotate and zoom. Polar plots, filled patches and regions are not drawn yet.</p>`],
            ['What it does not do', `<ul>
<li>It is not MATLAB, and results are not guaranteed identical in every case. The engine is tested against self-checking programs (linear algebra, differential equations, FFT, strings, cells and structures, plots, file input and output); check what you will rely on.</li>
<li>No <code>classdef</code> objects, no 64-bit integers beyond 2<sup>53</sup>, no <code>matfile</code>, <code>fminunc</code> or <code>del2</code>, no apps or interactive figures, and no toolboxes beyond the core language and a large part of the numerical functions.</li>
<li>Loops run at interpreter speed in the browser, noticeably slower than desktop MATLAB; vectorised code is much closer. A block that runs over 20 seconds is stopped, and the page offers 120.</li>
</ul>
${SOFTWARE_NOTE}`],
        ],
        faq: [
            ['Is this MATLAB?', 'No. It runs MATLAB-language code on an independent engine that is not made by or connected to The MathWorks. Most core-language scripts run; some features are missing, listed on this page.'],
            ['Is my code uploaded anywhere?', 'No. The engine is compiled to WebAssembly and runs in your browser. The code and data stay on your machine.'],
            ['Does it need a licence or an account?', 'No. There is nothing to install or sign in to.'],
            ['Can I run a whole project with several files?', 'Yes. Function files in the library are found by the blocks that call them, and data files are read by name. Save with its files writes the lot as one .cpz.'],
            ['Can I get my code back out?', 'Yes. Save as MATLAB project writes a zip with the script, its function and data files and a report, which runs in MATLAB or Octave. See the page on MATLAB homework and .m files.'],
        ],
        steps: null,
    },
    {
        slug: 'matlab-alternative-for-engineers',
        label: 'MATLAB alternative for engineers',
        group: 'alternative',
        title: 'A MATLAB-compatible option for engineering calculations',
        description: 'Where a browser calculation sheet that runs MATLAB-language code fits next to MATLAB or Octave, what it covers, what it does not, and when to keep MATLAB.',
        h1: 'A MATLAB-compatible option for engineering calculations',
        schema: ['software'],
        openOnly: true, // a worksheet sample, not a sheet sample: no embed frame
        open: 'matlab-roots-ode',
        related: ['run-matlab-code-online', 'matlab-homework-and-m-files', 'mathcad-alternative', 'excel-alternative-for-engineering-calculations'],
        runs: {},
        lead: `<p>MATLAB is good at numerical code. A calculation report is a different job: units that are checked, formulas a reviewer can read, results that are tied to the inputs, a document to hand over. CivilKit Calcs does the second job and now runs MATLAB-language code in the same sheet, so the numerical part and the report live in one file.</p>
<p>It is not a replacement for MATLAB, and this page is about where each fits.</p>`,
        sections: [
            ['What overlaps', `<ul>
<li><strong>Matrices and linear algebra:</strong> solve, eigenvalues, decompositions, sparse systems.</li>
<li><strong>Numerical methods:</strong> roots, integration, interpolation, optimisation, ordinary differential equations, FFT and filtering.</li>
<li><strong>Plots:</strong> 2-D plots and 3-D surfaces, contours and images.</li>
<li><strong>Programming:</strong> functions, recursion, structures, cell arrays, strings, tables, maps, error handling.</li>
</ul>
<p>The sample sheets show beam diagrams, a frame eigenproblem, a damped oscillator, a plate surface and a symbolic beam derivation, each written as a MATLAB block with Calcpad lines checking it.</p>`],
            ['What the sheet adds', `<ul>
<li>Quantities with units on the lines after the block, converted and checked by the engine.</li>
<li>A report with formulas typeset as maths, exportable to Word, Excel and PDF.</li>
<li>Input forms, so someone who does not write code can change a value and see the result.</li>
<li>No install: the sheet runs in a browser and works offline once it has loaded. The code stays on your machine.</li>
</ul>`],
            ['What MATLAB or Octave still does better', `<ul>
<li>Speed on loop-heavy code. In the browser loops run at interpreter speed.</li>
<li>Toolboxes, Simulink, apps, <code>classdef</code> programming and the long tail of functions. Not here.</li>
<li>Exact behaviour on edge cases. This engine is independent and tested against known values, not against MATLAB itself.</li>
<li>Large data and long runs. A block is limited to 20 seconds, or 120 if you agree.</li>
</ul>
<p>A sensible split: do the heavy lifting in MATLAB or Octave if you have them, and use the sheet when the result has to sit in a reviewed calculation with units, or when you do not have a licence to hand. Code written in a block can be saved back out as ordinary <code>.m</code> files.</p>
${SOFTWARE_NOTE}`],
        ],
        faq: [
            ['Can I use it instead of MATLAB?', 'For scripts built on the core language and common numerical functions, often yes. For toolboxes, Simulink, apps and classdef code, no. Try your own script before you commit to it.'],
            ['Will my existing .m files run?', 'Many will. Open the file, or put function files in the library. The errors name the missing function or the line that failed, so you can see quickly whether yours is in scope.'],
            ['How is it different from Octave?', 'Octave is a full, mature language implementation for the desktop. This runs in a browser tab, inside a calculation sheet with units and reports, and covers less of the language.'],
            ['Is it affiliated with MathWorks?', 'No. MATLAB is a trademark of The MathWorks, Inc.'],
        ],
        steps: null,
    },
    {
        slug: 'matlab-homework-and-m-files',
        label: 'MATLAB homework and .m files',
        group: 'guide',
        title: 'Work on MATLAB homework in a browser and hand in .m files',
        description: 'Write and test MATLAB-language code in a browser, then save a folder of .m files, data and a report that runs in MATLAB or Octave for a submission.',
        h1: 'Work on MATLAB homework in a browser and hand in .m files',
        schema: [],
        openOnly: true, // a worksheet sample, not a sheet sample: no embed frame
        open: 'matlab-beam-diagrams',
        related: ['run-matlab-code-online', 'matlab-alternative-for-engineers', 'export-calculations-to-word-excel-pdf'],
        runs: {},
        lead: `<p>If you do not have MATLAB to hand, you can still draft and test a script in a browser tab, then take it out as the files your course expects. <strong>Save as MATLAB project</strong> writes a zip that unpacks to one folder: your code as a <code>.m</code> script, the function files it uses, the data files it reads, and a printable report.</p>
<p>The engine is an independent implementation, not MATLAB. Before you submit, run the saved folder in MATLAB or Octave, because that is what your marker will use.</p>`,
        sections: [
            ['The steps', `<ol>
<li>Open your <code>.m</code> files with <strong>File, Open</strong> or by dropping them on the page. Function files go to the library, and the script opens as a worksheet.</li>
<li>Add the data files you use (CSV or text) the same way.</li>
<li>Run the script. Prints, errors and plots appear in the sheet; an error names the line.</li>
<li>Choose <strong>File, Save as MATLAB project (.zip)</strong>.</li>
</ol>`],
            ['What is in the zip', `<ul>
<li><code>&lt;name&gt;/&lt;name&gt;.m</code>: the code of the worksheet's blocks, one <code>%%</code> section per block.</li>
<li>Every function file the code calls, beside it at the top level, so MATLAB finds them with no path setup.</li>
<li>Every data file the code names in a string, beside the script, so relative file names work.</li>
<li><code>report.html</code>: the worksheet as calculated, with plots and results.</li>
<li><code>README.txt</code>: how to run it and what is not included.</li>
</ul>`],
            ['Keeping the whole job in one file', `<p><strong>Save with its files (.cpz)</strong> writes the worksheet and its data and function files as one bundle that opens here again with everything in place. That is for carrying your own work between machines. The MATLAB project zip is for handing code over.</p>`],
            ['Before you submit', `<ul>
<li>Run the saved script in MATLAB or Octave and compare the output. Results should agree for ordinary code, but this engine is not guaranteed identical to MATLAB.</li>
<li>Check that your course allows the tools you used. Some assignments require an autograder or particular toolboxes that are not here.</li>
<li>Features not supported here: <code>classdef</code>, <code>matfile</code>, 64-bit integers beyond 2<sup>53</sup>, apps and interactive figures, and toolboxes.</li>
</ul>
${SOFTWARE_NOTE}`],
        ],
        faq: [
            ['Can I submit the zip?', 'It unpacks to ordinary .m files, data files and an HTML report. Whether your course accepts that is for your instructor; check their rules.'],
            ['Do I need MATLAB to use this?', 'No, to write and test. You do need MATLAB or Octave to confirm the saved script runs the way your marker will run it.'],
            ['Where are my files stored?', 'In your browser, on your machine. Nothing is uploaded. Save the zip or the .cpz to keep a copy.'],
            ['Do plots come with the zip?', 'The script redraws them when run in MATLAB or Octave, and report.html shows them as the sheet drew them.'],
        ],
        steps: null,
    },
];
