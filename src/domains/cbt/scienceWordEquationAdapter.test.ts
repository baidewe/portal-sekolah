import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ommlXmlToLatex,
  mathMlXmlToLatex,
  convertWordClipboardHtmlToKatex,
  MIPA_FORMULA_TOOLBAR_GROUPS,
} from './scienceWordEquationAdapter';

test('ommlXmlToLatex converts Word fractions, roots, superscripts, integrals, and matrices cleanly', () => {
  // Fraction + square root: \frac{-b ± \sqrt{b^2 - 4ac}}{2a}
  const quadraticOmml = `
    <m:oMath>
      <m:f>
        <m:num>
          <m:r><m:t>-b±</m:t></m:r>
          <m:rad>
            <m:deg/>
            <m:e>
              <m:sSup><m:e><m:r><m:t>b</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup>
              <m:r><m:t>-4ac</m:t></m:r>
            </m:e>
          </m:rad>
        </m:num>
        <m:den><m:r><m:t>2a</m:t></m:r></m:den>
      </m:f>
    </m:oMath>`;

  const quadTex = ommlXmlToLatex(quadraticOmml);
  assert.equal(quadTex, '\\frac{-b\\pm \\sqrt{b^{2}-4ac}}{2a}');

  // Integral with limits
  const integralOmml = `
    <m:oMath>
      <m:nary>
        <m:naryPr><m:chr m:val="∫"/></m:naryPr>
        <m:sub><m:r><m:t>0</m:t></m:r></m:sub>
        <m:sup><m:r><m:t>2</m:t></m:r></m:sup>
        <m:e><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>3</m:t></m:r></m:sup></m:sSup><m:r><m:t>dx</m:t></m:r></m:e>
      </m:nary>
    </m:oMath>`;
  assert.equal(ommlXmlToLatex(integralOmml), '\\int_{0}^{2} x^{3}dx');

  // 2x2 Matrix inside parentheses
  const matrixOmml = `
    <m:oMath>
      <m:d>
        <m:dPr><m:begChr m:val="("/><m:endChr m:val=")"/></m:dPr>
        <m:e>
          <m:m>
            <m:mr><m:e><m:r><m:t>1</m:t></m:r></m:e><m:e><m:r><m:t>2</m:t></m:r></m:e></m:mr>
            <m:mr><m:e><m:r><m:t>3</m:t></m:r></m:e><m:e><m:r><m:t>4</m:t></m:r></m:e></m:mr>
          </m:m>
        </m:e>
      </m:d>
    </m:oMath>`;
  assert.equal(
    ommlXmlToLatex(matrixOmml),
    '\\left(\\begin{matrix} 1 & 2 \\\\ 3 & 4 \\end{matrix}\\right)'
  );
});

test('mathMlXmlToLatex converts Word Online / LibreOffice MathML to LaTeX', () => {
  const mml = `
    <math xmlns="http://www.w3.org/1998/Math/MathML">
      <mfrac>
        <mrow><mi>F</mi></mrow>
        <mrow><mi>m</mi></mrow>
      </mfrac>
      <mo>=</mo>
      <msqrt><msup><mi>v</mi><mn>2</mn></msup></msqrt>
    </math>`;
  assert.equal(mathMlXmlToLatex(mml), '\\frac{F}{m}=\\sqrt{v^{2}}');
});

test('convertWordClipboardHtmlToKatex translates Word conditional OMML and chemical sub/sup without duplicate garbage', () => {
  const wordClipboardHtml = `
    <html>
      <head><style>p { font-family: Calibri; }</style></head>
      <body>
        <p class="MsoNormal">Reaksi larutan H<sub>2</sub>SO<sub>4</sub> dengan ion Fe<sup>3+</sup> menghasilkan percepatan
        <!--[if gte msEquation 12]><m:oMath><m:f><m:num><m:r><m:t>6</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f></m:oMath><![endif]-->
        <!--[if !msEquation]>6/2 GARBAGE<![endif]-->
        m/s<sup>2</sup> pada suhu 30<sup>o</sup>C.</p>
      </body>
    </html>`;

  const res = convertWordClipboardHtmlToKatex(wordClipboardHtml);
  assert.equal(res.hasRichScience, true);
  assert.equal(res.convertedEquations, 1);
  assert.ok(res.convertedScripts >= 3);
  assert.ok(res.text.includes('$\\text{H}_{2}\\text{SO}_{4}$'), `Expected H2SO4 KaTeX, got: ${res.text}`);
  assert.ok(res.text.includes('$\\text{Fe}^{3+}$'), `Expected Fe3+ KaTeX, got: ${res.text}`);
  assert.ok(res.text.includes('$\\frac{6}{2}$'), `Expected fraction KaTeX, got: ${res.text}`);
  assert.ok(!res.text.includes('GARBAGE'), 'Must strip ![msEquation] duplicate fallback');
  assert.ok(res.text.includes('$30^\\circ\\text{C}$'), `Expected 30 deg C KaTeX, got: ${res.text}`);
});

test('MIPA_FORMULA_TOOLBAR_GROUPS covers all 4 science subjects with KaTeX snippets', () => {
  const ids = MIPA_FORMULA_TOOLBAR_GROUPS.map((g) => g.id);
  assert.deepEqual(ids, ['mat', 'fis', 'kim', 'bio']);
  for (const g of MIPA_FORMULA_TOOLBAR_GROUPS) {
    assert.ok(g.items.length >= 6, `${g.id} should provide at least 6 quick presets`);
    for (const item of g.items) {
      assert.ok(item.snippet.startsWith('$') && item.snippet.endsWith('$'));
    }
  }
});
