export interface CertificatePdfParams {
  studentName: string;
  rollNo?: string;
  examTitle: string;
  subject?: string;
  score: number;
  maxScore: number;
  percentage: number;
  isPassed: boolean;
  evaluatedAt: string | Date;
  verificationToken?: string;
  verificationUrl?: string;
  skillDna?: Array<{ category: string; score: number }>;
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Opens a print-ready A4 landscape certificate view and triggers browser Save-as-PDF / Print dialog.
 */
export function downloadCertificatePdf(params: CertificatePdfParams): void {
  const win = window.open('', '_blank', 'width=1100,height=780');
  if (!win) {
    alert('Please allow pop-ups to generate and download your Certificate PDF.');
    return;
  }

  const formattedDate = new Date(params.evaluatedAt || Date.now()).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const skillsHtml =
    Array.isArray(params.skillDna) && params.skillDna.length > 0
      ? `<div class="skills-grid">
          ${params.skillDna
            .slice(0, 4)
            .map(
              (s) => `
            <div class="skill-pill">
              <span class="skill-name">${escapeHtml(s.category)}</span>
              <span class="skill-score">${escapeHtml(s.score)}%</span>
            </div>`
            )
            .join('')}
        </div>`
      : '';

  const certId = params.verificationToken || `EVT-CERT-${Date.now().toString(36).toUpperCase()}`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>EvalTech Certificate - ${escapeHtml(params.studentName)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
      padding: 16px;
    }
    .cert-frame {
      width: 100%;
      max-width: 980px;
      background: #ffffff;
      border: 10px solid #1e1b4b;
      outline: 3px solid #6366f1;
      outline-offset: -18px;
      padding: 42px 52px;
      position: relative;
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.12);
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #e2e8f0;
      padding-bottom: 16px;
      margin-bottom: 28px;
    }
    .brand {
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.5px;
      color: #0f172a;
    }
    .brand span { color: #4f46e5; }
    .badge {
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 1px;
      background: ${params.isPassed ? '#ecfdf5' : '#fef3c7'};
      color: ${params.isPassed ? '#047857' : '#92400e'};
      border: 1px solid ${params.isPassed ? '#a7f3d0' : '#fde68a'};
    }
    .subtitle {
      text-align: center;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 3px;
      text-transform: uppercase;
      color: #4f46e5;
      margin-bottom: 10px;
    }
    .title {
      text-align: center;
      font-size: 34px;
      font-weight: 800;
      color: #0f172a;
      margin-bottom: 14px;
    }
    .presented {
      text-align: center;
      font-size: 14px;
      color: #475569;
      margin-bottom: 8px;
    }
    .recipient {
      text-align: center;
      font-size: 36px;
      font-weight: 800;
      color: #1e1b4b;
      border-bottom: 2px solid #c7d2fe;
      display: inline-block;
      padding: 4px 28px 8px;
      margin: 0 auto 14px;
    }
    .recipient-wrap { text-align: center; }
    .exam-desc {
      text-align: center;
      font-size: 15px;
      color: #334155;
      max-width: 720px;
      margin: 0 auto 24px;
      line-height: 1.6;
    }
    .metrics {
      display: flex;
      justify-content: center;
      gap: 24px;
      margin-bottom: 24px;
    }
    .metric-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 24px;
      text-align: center;
      min-width: 150px;
    }
    .metric-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      color: #64748b;
      letter-spacing: 0.8px;
    }
    .metric-val {
      font-size: 20px;
      font-weight: 800;
      color: #0f172a;
      margin-top: 4px;
    }
    .skills-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
      margin: 0 auto 24px;
      max-width: 680px;
    }
    .skill-pill {
      display: flex;
      justify-content: space-between;
      padding: 8px 14px;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 700;
      color: #1e1b4b;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-top: 2px solid #e2e8f0;
      padding-top: 18px;
      font-size: 11px;
      color: #64748b;
    }
    .sig-line {
      width: 180px;
      border-top: 1px solid #334155;
      padding-top: 6px;
      text-align: center;
      font-weight: 700;
      color: #0f172a;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .cert-frame { box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="cert-frame">
    <div class="header">
      <div class="brand">Eval<span>Tech</span> Assessment Credential</div>
      <div class="badge">${params.isPassed ? 'Verified Pass' : 'Completed'}</div>
    </div>

    <div class="subtitle">Certificate of Competency</div>
    <div class="title">${escapeHtml(params.examTitle)}</div>
    <div class="presented">This certifies that</div>
    <div class="recipient-wrap">
      <div class="recipient">${escapeHtml(params.studentName)}</div>
    </div>

    <div class="exam-desc">
      ${params.rollNo ? `Candidate ID: <strong>${escapeHtml(params.rollNo)}</strong> &bull; ` : ''}
      Subject: <strong>${escapeHtml(params.subject || 'Technical Assessment')}</strong><br />
      Successfully completed the proctored evaluation with verified automated &amp; rubric assessment.
    </div>

    <div class="metrics">
      <div class="metric-box">
        <div class="metric-label">Total Score</div>
        <div class="metric-val">${escapeHtml(params.score)} / ${escapeHtml(params.maxScore)}</div>
      </div>
      <div class="metric-box">
        <div class="metric-label">Percentage</div>
        <div class="metric-val">${escapeHtml(params.percentage)}%</div>
      </div>
      <div class="metric-box">
        <div class="metric-label">Issued Date</div>
        <div class="metric-val" style="font-size: 14px; margin-top: 8px;">${escapeHtml(formattedDate)}</div>
      </div>
    </div>

    ${skillsHtml}

    <div class="footer">
      <div>
        <div><strong>Credential ID:</strong> ${escapeHtml(certId)}</div>
        ${
          params.verificationUrl
            ? `<div><strong>Verify Online:</strong> ${escapeHtml(params.verificationUrl)}</div>`
            : ''
        }
      </div>
      <div class="sig-line">EvalTech Examination Authority</div>
    </div>
  </div>
  <script>
    window.onload = function () {
      setTimeout(function () { window.print(); }, 250);
    };
  </script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
