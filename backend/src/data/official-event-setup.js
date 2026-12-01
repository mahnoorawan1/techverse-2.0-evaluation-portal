export const EXPECTED_PROJECT_COUNTS = Object.freeze({
  'hardware-innovation': 11,
  'final-year-design-project': 11,
  'software-development': 10,
  'poster-design-competition': 12,
});

export const OFFICIAL_JUDGES = Object.freeze([
  { displayName: 'Mr. Hammad Munami', categoryKey: 'hardware-innovation' },
  { displayName: 'Dr. Awais Gul', categoryKey: 'hardware-innovation' },
  { displayName: 'Dr. Nadia Mustaqim Ansari', categoryKey: 'hardware-innovation' },
  { displayName: 'Mr. Zafar Imam', categoryKey: 'final-year-design-project' },
  { displayName: 'Mr. Faraz Hussain', categoryKey: 'final-year-design-project' },
  { displayName: 'Dr. Zulfiqar Hussain Pathan', categoryKey: 'final-year-design-project' },
  { displayName: 'Ms. Maryam Haseeb', categoryKey: 'software-development' },
  { displayName: 'Mr. Ahmad Mustafeen', categoryKey: 'software-development' },
  { displayName: 'Ms. Noor-ul-Huda', categoryKey: 'software-development' },
  { displayName: 'Mr. Muhammad Hasan Abbasi', categoryKey: 'poster-design-competition' },
  { displayName: 'Dr. Ghulam Mujtaba', categoryKey: 'poster-design-competition' },
  { displayName: 'Dr. Muhammad Hashim Dahri', categoryKey: 'poster-design-competition' },
]);

export const OFFICIAL_RUBRIC_LEVELS = Object.freeze([
  { key: 'poor', name: 'Poor', order: 1, min: 0, max: 2 },
  { key: 'satisfactory', name: 'Satisfactory', order: 2, min: 3, max: 5 },
  { key: 'good', name: 'Good', order: 3, min: 6, max: 8 },
  { key: 'excellent', name: 'Excellent', order: 4, min: 9, max: 10 },
]);

const criterion = (name, poor, satisfactory, good, excellent) => ({
  name,
  maxScore: 10,
  descriptions: [poor, satisfactory, good, excellent],
});

export const OFFICIAL_RUBRICS = Object.freeze([
  {
    categoryKey: 'poster-design-competition',
    sourceTitle: 'Techverse 2.0 (POSTER)',
    maxScore: 50,
    criteria: [
      criterion(
        'Relevance with Industry/ Society',
        'Topic is unclear or unrelated; shows little understanding of the subject or its technical context.',
        'Topic is generally relevant; demonstrates basic understanding but contains gaps or inaccuracies.',
        'Topic is relevant and demonstrates good understanding of key concepts with mostly accurate information.',
        'Topic is highly relevant; demonstrates thorough, accurate understanding and strong command of technical concepts.',
      ),
      criterion(
        'Content & technical Accuracy',
        'Little originality; ideas are copied or presented without creative input.',
        'Some original elements are present, but the approach is mostly conventional.',
        'Shows clear originality and creative thinking in presenting or developing the idea.',
        'Highly original and creative; presents a distinctive idea or perspective with strong value.',
      ),
      criterion(
        'Visual Design and Layout',
        'Poor layout; visuals are confusing, cluttered, or difficult to read.',
        'Basic layout; some visual organization, but consistency or readability needs improvement.',
        'Well-organized layout, effective visuals, readable text, and consistent design.',
        'Excellent, polished design with strong visual hierarchy, balance, and highly effective use of visuals.',
      ),
      criterion(
        'Demonstration and presentation',
        'Main message is unclear; content is disorganized and difficult to understand.',
        'Main message is partly clear; some information is vague, lengthy, or poorly connected.',
        'Communicates the main idea clearly and logically using concise, understandable content.',
        'Communicates complex ideas exceptionally clearly and concisely; highly coherent and engaging.',
      ),
      criterion(
        'Technical Quality and Professionalism',
        'Technical presentation is incomplete or inaccurate; lacks care and professional standards.',
        'Basic technical quality; noticeable errors or inconsistencies in content, formatting, or references.',
        'Technically sound and carefully prepared, with appropriate terminology and generally professional presentation.',
        'Highly accurate and polished; excellent technical detail, consistency, and professional presentation.',
      ),
    ],
  },
  {
    categoryKey: 'software-development',
    sourceTitle: 'Techverse 2.0 (Software)',
    maxScore: 50,
    criteria: [
      criterion(
        'Problem Definition and Relevance',
        'Problem is unclear, poorly defined, or lacks relevance; objectives are missing.',
        'Identifies a relevant problem, but its scope, objectives, or justification are only partly clear.',
        'Clearly defines a relevant problem, objectives, and intended users or beneficiaries.',
        'Defines a significant, well-scoped problem with compelling justification, clear objectives, and strong user relevance.',
      ),
      criterion(
        'Modern tool usage',
        'Poor structure; code is difficult to follow, inefficient, or lacks basic organization.',
        'Basic structure and coding practices, but modularity, readability, or maintainability is limited.',
        'Good structure, readable and modular code, and appropriate design practices.',
        'Well-architected, efficient, maintainable software with excellent code quality and sound design decisions.',
      ),
      criterion(
        'Software Design and Implementation',
        'Software is non-functional or major features are missing; implementation does not address the problem.',
        'Some features work, but important functions are incomplete or unreliable.',
        'Core features work as intended; implementation addresses the stated problem with minor issues.',
        'Fully functional, reliable implementation; features work cohesively and effectively address the problem.',
      ),
      criterion(
        'Innovation, Usability and Impact',
        'No meaningful innovation; difficult to use and offers little practical value.',
        'Some useful or original features, but usability or expected impact is limited.',
        'Shows useful innovation, good usability, and clear potential benefit to users.',
        'Highly innovative and user-focused; delivers strong practical value and convincing potential impact.',
      ),
      criterion(
        'Team work and lifelong learning',
        'Poor coordination; contribution is unclear and little evidence of independent learning.',
        'Some collaboration and individual contribution; limited evidence of learning or initiative.',
        'Effective collaboration with identifiable contributions; demonstrates initiative and learning.',
        'Excellent coordination and balanced contributions; strong initiative, reflection, and ability to learn independently.',
      ),
    ],
  },
  {
    categoryKey: 'hardware-innovation',
    sourceTitle: 'Techverse 2.0 (Hardware)',
    maxScore: 50,
    criteria: [
      criterion(
        'Understanding of Technical Concept and Engineering',
        'Technical concept is unclear or incorrect; demonstrates little understanding of engineering principles.',
        'Basic concept is presented, but explanation of principles or design choices is incomplete.',
        'Clear concept supported by sound engineering understanding and appropriate design choices.',
        'Thorough command of the concept; engineering principles and design decisions are explained and justified convincingly.',
      ),
      criterion(
        'Innovation and Problem-Solving',
        'No clear problem-solving approach or original contribution.',
        'Basic solution with limited originality; addresses only part of the problem.',
        'Demonstrates creative problem-solving and a useful improvement or adaptation.',
        'Highly innovative solution; resolves the problem effectively through well-justified engineering choices.',
      ),
      criterion(
        'Hardware Implementation and working',
        'Hardware is non-functional or incomplete; major components are missing or incorrectly integrated.',
        'Partial implementation; some components function, but integration or reliability has notable issues.',
        'Hardware works as intended with appropriate component integration and only minor issues.',
        'Fully functional, reliable implementation with effective component integration and sound engineering execution.',
      ),
      criterion(
        'Testing, Results and Validation',
        'No meaningful testing or evidence; results are absent or unreliable.',
        'Limited testing; some results are provided but validation is incomplete.',
        'Relevant tests are performed; results support functionality with reasonable technical validation.',
        'Systematic testing with clear, convincing results; performance and functionality are thoroughly validated.',
      ),
      criterion(
        'Demonstration with Professional attitude aspect',
        'Demonstration is incomplete; explanation is unclear and professional practices are not followed.',
        'Basic demonstration and explanation; some difficulty communicating the design or following good practice.',
        'Clear demonstration and explanation; handles the prototype appropriately and follows good technical practice.',
        'Confident, well-structured demonstration; explains design and operation exceptionally well and follows professional engineering practice.',
      ),
    ],
  },
  {
    categoryKey: 'final-year-design-project',
    sourceTitle: 'Techverse 2.0 (FYP)',
    maxScore: 50,
    criteria: [
      criterion(
        'Problem Analysis and Objectives',
        'Problem is unclear; little evidence of requirements analysis or system design.',
        'Basic problem identified; requirements and design are partially explained.',
        'Problem and requirements are clearly analyzed; design is appropriate with minor gaps.',
        'Problem is well-defined; thorough requirements analysis and a complete, justified system design.',
      ),
      criterion(
        'Project design and implementation',
        'Prototype or implementation is incomplete; little or no meaningful testing is demonstrated.',
        'Basic implementation is demonstrated; limited testing with major gaps in results or validation.',
        'Working implementation with relevant testing; results are mostly valid and explained.',
        'Complete, reliable implementation; systematic testing and convincing validation of results.',
      ),
      criterion(
        'Use of Modern Tools & techiques',
        'Tools, technologies, or methods are unsuitable or used ineffectively; little justification.',
        'Basic tools are used, with limited proficiency or explanation of their selection.',
        'Appropriate modern tools and technologies are used competently and justified.',
        'Advanced and appropriate tools are selected, integrated, and used proficiently with clear justification.',
      ),
      criterion(
        'Impact & deliveriable',
        'Limited consideration of users, societal impact, ethics, safety, or project planning.',
        'Some relevant considerations identified, but treatment and project planning are basic.',
        'Relevant societal, ethical, safety, and user considerations addressed; project is reasonably managed.',
        'Strong evaluation of societal, ethical, safety, and user impacts; clear planning, milestones, and responsible execution.',
      ),
      criterion(
        'Teamwork and Lifelong Learning',
        'Poor coordination; contribution is unclear and little evidence of independent learning.',
        'Some collaboration and individual contribution; limited evidence of learning or initiative.',
        'Effective collaboration with identifiable contributions; demonstrates initiative and learning.',
        'Excellent coordination and balanced contributions; strong initiative, reflection, and ability to learn independently.',
      ),
    ],
  },
]);

export function judgeLoginId(displayName) {
  const slug = displayName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(mr|ms|mrs|dr)\.?\s+/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `tv2-judge-${slug}`;
}
