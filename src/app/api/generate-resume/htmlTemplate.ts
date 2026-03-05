export interface Experience {
  id: string;
  role: string;
  company: string;
  location: string;
  startDate: string;
  endDate: string;
  description: string[];
}

export interface Education {
  id: string;
  degree: string;
  school: string;
  location: string;
  year: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
}

export interface ResumeData {
  fullName: string;
  location: string;
  phone: string;
  email: string;
  linkedin: string;
  website: string;
  profile: string;
  professionalSkills: string;
  technicalSkills: string;
  experience: Experience[];
  projects: Project[];
  education: Education[];
  additionalInfo: {
    languages: string;
    portfolio: string;
    showreel: string;
    socials: string;
  };
}

/**
 * Escapes special characters in a string for safe HTML injection.
 */
export function escapeHtml(unsafe: string): string {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const RESUME_CSS = `
    /* ── Page setup: Puppeteer uses @page for consistent margins on every page ── */
    @page {
      size: A4;
      margin: 15mm 18mm;
    }

    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    html, body {
      width: 100%;
      background: white;
      font-family: 'Times New Roman', Times, Georgia, serif;
      font-size: 10.5pt;
      color: #000;
      line-height: 1.45;
    }

    /* ── Header ── */
    .resume-name {
      text-align: center;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 22pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      margin-bottom: 4px;
    }
    .resume-title {
      text-align: center;
      font-size: 11pt;
      letter-spacing: 0.02em;
      margin-bottom: 5px;
    }
    .resume-contact {
      text-align: center;
      font-size: 10pt;
      margin-bottom: 3px;
    }
    .resume-links {
      text-align: center;
      font-size: 10pt;
      margin-bottom: 2px;
    }
    .resume-links a {
      color: #000;
      text-decoration: underline;
    }

    /* ── Section headers ── */
    .section-header { margin-top: 14px; margin-bottom: 6px; }
    .section-title {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 10.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 3px;
    }
    .section-rule { border-bottom: 1.5px solid #000; }

    /* ── Profile ── */
    .profile-text {
      font-size: 10.5pt;
      line-height: 1.55;
      text-align: justify;
    }

    /* ── Skills ── */
    .skills-text { font-size: 10.5pt; line-height: 1.6; }

    /* ── Experience ── */
    .exp-block { margin-bottom: 11px; page-break-inside: avoid; }
    .exp-header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      flex-wrap: nowrap;
    }
    .exp-title {
      font-weight: 700;
      font-size: 10.5pt;
      flex: 1 1 auto;
    }
    .exp-date {
      font-size: 10pt;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .exp-location {
      font-style: italic;
      font-size: 10pt;
      margin: 1px 0 4px;
    }
    .bullet-list {
      margin: 4px 0 0 18px;
      padding: 0;
      list-style-type: disc;
    }
    .bullet-list li {
      font-size: 10.5pt;
      margin-bottom: 3px;
      line-height: 1.5;
    }

    /* ── Education ── */
    .edu-block { font-size: 10.5pt; margin-bottom: 5px; }

    /* ── Additional ── */
    .additional-line { font-size: 10.5pt; line-height: 1.7; }
`;

function sectionHeader(title: string): string {
  return `
    <div class="section-header">
      <div class="section-title">${escapeHtml(title)}</div>
      <div class="section-rule"></div>
    </div>`;
}

function renderExperience(data: ResumeData): string {
  if (!data.experience || data.experience.length === 0) return '';
  return sectionHeader('Professional Experience') + data.experience.map(exp => `
    <div class="exp-block">
      <div class="exp-header">
        <span class="exp-title">${escapeHtml(exp.role || '')}${exp.company ? ` | ${escapeHtml(exp.company)}` : ''}</span>
        <span class="exp-date">${escapeHtml(exp.startDate || '')} – ${escapeHtml(exp.endDate || '')}</span>
      </div>
      ${exp.location ? `<div class="exp-location">${escapeHtml(exp.location)}</div>` : ''}
      <ul class="bullet-list">
        ${(exp.description || []).map(p => `<li>${escapeHtml(p)}</li>`).join('')}
      </ul>
    </div>`).join('');
}

function renderProjects(data: ResumeData): string {
  if (!data.projects || data.projects.length === 0) return '';
  return sectionHeader('Selected Credits') + `
    <ul class="bullet-list" style="margin-top:5px">
      ${data.projects.map(p => `<li><strong>${escapeHtml(p.name || '')}</strong>${p.description ? ` | ${escapeHtml(p.description)}` : ''}</li>`).join('')}
    </ul>`;
}

function renderEducation(data: ResumeData): string {
  if (!data.education || data.education.length === 0) return '';
  return sectionHeader('Education') + data.education.map(e => `
    <div class="edu-block">
      <strong>${escapeHtml(e.degree || '')}</strong>${e.school ? ` | ${escapeHtml(e.school)}` : ''}${e.location ? `, ${escapeHtml(e.location)}` : ''}${e.year ? ` | ${escapeHtml(e.year)}` : ''}
    </div>`).join('');
}

function renderAdditional(data: ResumeData): string {
  const ai = data.additionalInfo;
  if (!ai) return '';
  const parts: string[] = [];
  if (ai.languages) parts.push(`<strong>Languages:</strong> ${escapeHtml(ai.languages)}`);
  if (ai.portfolio) parts.push(`<strong>Portfolio:</strong> ${escapeHtml(ai.portfolio)}`);
  if (ai.showreel) parts.push(`<strong>Showreel:</strong> ${escapeHtml(ai.showreel)}`);
  if (ai.socials) parts.push(`<strong>Socials:</strong> ${escapeHtml(ai.socials)}`);
  if (parts.length === 0) return '';
  return sectionHeader('Additional') + `
    <div class="additional-line">${parts.join('&nbsp;&nbsp;&nbsp;')}</div>`;
}

export function generateResumeHtml(data: ResumeData): string {
  const allSkills = [data.professionalSkills, data.technicalSkills]
    .filter(Boolean)
    .map(escapeHtml)
    .join(' | ');

  const contactItems = [data.location, data.phone, data.email]
    .filter(Boolean)
    .map(escapeHtml)
    .join(' | ');

  const linkItems = [data.linkedin, data.website]
    .filter(Boolean)
    .map(l => `<a href="https://${escapeHtml(l)}">${escapeHtml(l)}</a>`)
    .join(' | ');

  const fullName = escapeHtml(data.fullName || 'Resume');
  const profile = data.profile ? escapeHtml(data.profile) : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${fullName}</title>
  <style>
${RESUME_CSS}
  </style>
</head>
<body>

  <!-- Header -->
  <div class="resume-name">${fullName}</div>
  <div class="resume-title">Producer &amp; Creative Director</div>
  <div class="resume-contact">${contactItems}</div>
  ${linkItems ? `<div class="resume-links">${linkItems}</div>` : ''}

  <!-- Profile -->
  ${profile ? sectionHeader('Profile') + `<p class="profile-text">${profile}</p>` : ''}

  <!-- Core Skills -->
  ${allSkills ? sectionHeader('Core Skills') + `<p class="skills-text">${allSkills}</p>` : ''}

  <!-- Experience -->
  ${renderExperience(data)}

  <!-- Projects / Credits -->
  ${renderProjects(data)}

  <!-- Education -->
  ${renderEducation(data)}

  <!-- Additional -->
  ${renderAdditional(data)}

</body>
</html>`;
}

