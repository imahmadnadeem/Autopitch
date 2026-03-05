import test from 'node:test';
import { strict as assert } from 'node:assert';
import { escapeHtml, generateResumeHtml, ResumeData } from './htmlTemplate';

test('escapeHtml sanitizes special characters correctly', () => {
    assert.strictEqual(escapeHtml('<script>alert("xss & \'evil\'")</script>'), '&lt;script&gt;alert(&quot;xss &amp; &#039;evil&#039;&quot;)&lt;/script&gt;');
    assert.strictEqual(escapeHtml('Hello World'), 'Hello World');
    assert.strictEqual(escapeHtml(''), '');
    assert.strictEqual(escapeHtml(undefined as unknown as string), '');
});

test('generateResumeHtml handles complete data', () => {
    const data: ResumeData = {
        fullName: 'Jane <Doe>',
        location: 'New York',
        phone: '555-1234',
        email: 'jane@example.com',
        linkedin: 'linkedin.com/in/janedoe',
        website: 'janedoe.com',
        profile: 'A seasoned <strong>professional</strong>.',
        professionalSkills: 'Project Management',
        technicalSkills: 'TypeScript, React',
        experience: [{
            id: '1',
            role: 'Lead Dev',
            company: 'Tech Corp & Co.',
            location: 'NY',
            startDate: '2020',
            endDate: 'Present',
            description: ['Led a <team> of 5.'],
        }],
        projects: [{
            id: 'p1',
            name: 'Project "Alpha"',
            description: 'Built something cool.',
        }],
        education: [{
            id: 'e1',
            degree: 'B.S. CS',
            school: 'University',
            location: 'NY',
            year: '2019',
        }],
        additionalInfo: {
            languages: 'English, Spanish',
            portfolio: 'portfolio.com',
            showreel: 'vimeo.com',
            socials: '@janedoe',
        }
    };

    const html = generateResumeHtml(data);

    // Escaping checks
    assert.ok(html.includes('Jane &lt;Doe&gt;'));
    assert.ok(html.includes('A seasoned &lt;strong&gt;professional&lt;/strong&gt;.'));
    assert.ok(html.includes('Tech Corp &amp; Co.'));
    assert.ok(html.includes('Led a &lt;team&gt; of 5.'));
    assert.ok(html.includes('Project &quot;Alpha&quot;'));

    // Overall inclusion checks
    assert.ok(html.includes('Jane &lt;Doe&gt;'));
    assert.ok(html.includes('555-1234'));
    assert.ok(html.includes('jane@example.com'));
    assert.ok(html.includes('TypeScript, React'));
});

test('generateResumeHtml handles missing and partial data gracefully', () => {
    const data: ResumeData = {
        fullName: '',
        location: '',
        phone: '',
        email: '',
        linkedin: '',
        website: '',
        profile: '',
        professionalSkills: '',
        technicalSkills: '',
        experience: [],
        projects: [],
        education: [],
        additionalInfo: { languages: '', portfolio: '', showreel: '', socials: '' }
    };

    const html = generateResumeHtml(data);
    assert.ok(!html.includes('undefined')); // Should not render the word 'undefined'
    assert.ok(!html.includes('null'));
    assert.ok(html.includes('<title>Resume</title>')); // Default title
});
