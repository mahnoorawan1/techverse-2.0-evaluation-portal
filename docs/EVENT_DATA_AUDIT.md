# TechVerse 2.0 Event Data Audit

This audit rechecks the original files currently under `docs/`. The files are directly in `docs/`; there is no `docs/event-data/` directory. The earlier audit draft was not treated as an original source and its temporary dummy project rows have been removed.

## Sources inspected

- `TECHVERSE-2_0_Guest_List (1).pdf` — event date, venue, and category-labelled guest/judge list.
- `projects listed with students name.docx` — registered project titles, category sections, batch labels, and participant/roll fields.
- `project and poster rubrics -updated.xlsx` — four rubric sheets and score descriptions.
- `students strength.docx` — student batch roster; not a project list.
- `WhatsApp Image 2026-11-18 at 10.37.30.jpeg` — society logo.

## 1. Event overview

The guest-list PDF names the event **TECHVERSE 2.0**, dated **Wednesday, 2nd December 2026**, at **Department of Computer System Engineering**.

The project-list document identifies **Dawood University of Engineering & Technology, Karachi**, Department of Computer System Engineering, and gives the address **M.A. Jinnah Road, Karachi-74800 (Pakistan)**. The PDF does not state an event start/end time or a more specific campus venue.

The four academic rubric sheets are:

| Rubric sheet title | Projects-list section | Listed projects |
| --- | --- | ---: |
| Techverse 2.0 (FYP) | LIST OF FINAL YEAR DESIGN PROJECT BATCH-2023-FALL | 11 |
| Techverse 2.0 (Software) | LIST OF SOFTWARE DEVELOPMENT PROJECTS BATCH-2024-FALL | 10 |
| Techverse 2.0 (Hardware) | LIST OF HARDWARE INNOVATION PROJECTS BATCH-2025-FALL | 11 |
| Techverse 2.0 (POSTER) | LIST OF POSTER DESIGN COMPETITION BATCH-2026-FALL | 12 |

The canonical category name is **Final Year Design Project**. **FYDP** in the judge PDF and **FYP** in the rubric are aliases for this same category; do not create separate categories for them. **PUBG Competition is separate and excluded** from academic categories, judges, projects, rubric totals, and database evaluation data.

## 2. Judges and category assignments

The guest-list PDF contains 12 people in four category groups. Per the user's clarification, these are the judges/evaluators and each parenthetical label is their category assignment.

| Judge/evaluator name as shown | Category label in PDF |
| --- | --- |
| Mr. Hammad Munami | Hardware |
| Dr. Awais Gul | Hardware |
| Dr. Nadia Mustaqim Ansari | Hardware |
| Mr. Zafar Imam | FYDP |
| Mr. Faraz Hussain | FYDP |
| Dr. Zulfiqar Hussain Pathan | FYDP |
| Ms. Maryam Haseeb | Software |
| Mr. Ahmad Mustafeen | Software |
| Ms. Noor-ul-Huda | Software |
| Mr. Muhammad Hasan Abbasi | Poster |
| Dr. Ghulam Mujtaba | Poster |
| Dr. Muhammad Hashim Dahri | Poster |

There are **3 judges each** for Hardware, **Final Year Design Project** (shown as FYDP in the judge PDF), Software, and Poster. No duplicate judge names are apparent in the PDF. Per the user's assignment rule, each category judge evaluates every academic project in that category. These project scopes are derived from the category assignments and project categories; no individual project assignment records are manually invented.

| Category group | Judges | Projects | Derived independent judge-project pairs |
| --- | ---: | ---: | ---: |
| Hardware / Hardware Innovation | 3 | 11 | 33 |
| Software / Software Development | 3 | 10 | 30 |
| Poster / POSTER | 3 | 12 | 36 |
| **Final Year Design Project** (FYDP/FYP aliases) | 3 | 11 | 33 |
| **Total** | **12** | **44** | **132** |

Calculation: Hardware 3 x 11 = 33; Software 3 x 10 = 30; Poster 3 x 12 = 36; Final Year Design Project 3 x 11 = 33. **33 + 30 + 36 + 33 = 132 expected judge/project pairs.** The database derives each pair from a category assignment and every active project in that category; each pair has its own evaluation. No per-project assignment matrix is needed.

The PDF calls its column **“Guest Name”**, while the user has confirmed these guests are evaluators. No login IDs or passwords are present in the documents. The three teacher-admin account names/identities are also not provided.

## 3. Registered projects and categories

The DOCX provides four project sections with project titles. It includes team names and roll-number fields, but multiple names/roll numbers in a row are concatenated in single cells without reliable separators. The project titles and section counts are clear; individual student-to-roll-number pairings should be checked against a corrected roster before loading member data. Under the confirmed assignment rule, a category assignment expands to all active projects in that category.

### Final Year Design Project — Batch-2023-Fall (11)

1. Sentinel IQ: An Event-Centric, Multi-Model Intelligence and Situational Awareness
2. AI-Based Multi-model Deepfake Detection for image and videos using visual Physiological Signals
3. Aero Turn (AI-Powered OTP System)
4. MakD Business System: A Modular, Auditable Enterprise Resource Planning Platform for Small and Medium Enterprises
5. Eco Pulse: A Satellite-Based Environmental Intelligence Platform for Urban Thermal, Land-Suitability, and Air-Quality Analysis in Karachi
6. Safe Vision: Real-Time PPE Compliance Monitoring System Using Computer Vision
7. Hardware-Attested Out of Based Network Tap & Intrusion Detection Appliance
8. TwinLab: A Non-Invasive, Digital-Twin Based Predictive Platform for Industrial and SME Machinery
9. Scholar Sphere: An Multi-Model AI-Driven Intelligent Educational Opportunity Orchestration and Peer-Mentorship Ecosystem
10. Medora AI-Powered Portable Diagnostic Device for Rural Healthcare with Smart & Advanced Stethoscope, IoT Vitals, and Cloud-Connected Telemedicine
11. A Smart Sports Court Marketplace for Pakistan

### Software Development Projects — Batch-2024-Fall (10)

1. PUKAR: Karachi Emergency Response System
2. Air Gesture
3. Talk to text
4. Human Capital Management [HCM lite]
5. AI-Powered Smart Warehouse Automation System
6. AI-Powered Vision Analytics for Real-Time Football Detection & People Counting
7. AI University Assistant
8. AI based Verification System
9. Smart University Parking Management System
10. Good Trade Coupon & Deals Web Platform

### Hardware Innovation Projects — Batch-2025-Fall (11)

1. Smart Dustbin
2. Line Following Robot
3. Hand Gesture Controlled Robot Car
4. Smart Patient Health Monitoring System And Medical Pill Reminder
5. Smart Electrical Load Management and protection system
6. Home Automation
7. Solar Tracking Device
8. Obstacle Avoiding Robot
9. Vehicle Speed Detector
10. Smart Water Quality Monitoring System (H2Know)
11. Security Surveillance Robotic Car

### Poster Design Competition — Batch-2026-Fall (12)

1. AI for Climate Action
2. Green Computing & Sustainable AI
3. The Post-Quantum Security Paradigm
4. Pakistan’s Economy & ICT Industry
5. Is Pakistan Prepared for the Quantum Era?
6. Human Brain vs AI
7. AI’s Hidden Thirst: The Water Cost of the Digital Revolution
8. Fortifying the Digital Frontier
9. Cybersecurity & Digital Privacy
10. Cyber-Attacks
11. Real Time AI Surveillance
12. Inside the Web Browser

**Total listed academic projects: 44.** No exact or case-insensitive duplicate project titles were found within or across the four sections. The roster-only phrase “Cyber security & digital privacy” resembles poster project 9 but appears in a student-name field with roll number “Unknown”; it is not a separate project record and should not be merged or counted without organizer confirmation.

## 4. Evaluation rubrics

Each rubric has five criteria worth **10 marks each**, for a total of **50 marks**. The four workbook performance bands are **Poor (0–2)**, **Satisfactory (3–5)**, **Good (6–8)**, and **Excellent (9–10)**. The criteria and level descriptions below preserve the workbook wording; only incidental leading/trailing cell whitespace is omitted.

### POSTER — Total Out of 50 Marks

| Criterion (max) | Poor (0–2) | Satisfactory (3–5) | Good (6–8) | Excellent (9–10) |
| --- | --- | --- | --- | --- |
| Relevance with Industry/ Society (10) | Topic is unclear or unrelated; shows little understanding of the subject or its technical context. | Topic is generally relevant; demonstrates basic understanding but contains gaps or inaccuracies. | Topic is relevant and demonstrates good understanding of key concepts with mostly accurate information. | Topic is highly relevant; demonstrates thorough, accurate understanding and strong command of technical concepts. |
| Content & technical Accuracy (10) | Little originality; ideas are copied or presented without creative input. | Some original elements are present, but the approach is mostly conventional. | Shows clear originality and creative thinking in presenting or developing the idea. | Highly original and creative; presents a distinctive idea or perspective with strong value. |
| Visual Design and Layout (10) | Poor layout; visuals are confusing, cluttered, or difficult to read. | Basic layout; some visual organization, but consistency or readability needs improvement. | Well-organized layout, effective visuals, readable text, and consistent design. | Excellent, polished design with strong visual hierarchy, balance, and highly effective use of visuals. |
| Demonstration and presentation (10) | Main message is unclear; content is disorganized and difficult to understand. | Main message is partly clear; some information is vague, lengthy, or poorly connected. | Communicates the main idea clearly and logically using concise, understandable content. | Communicates complex ideas exceptionally clearly and concisely; highly coherent and engaging. |
| Technical Quality and Professionalism (10) | Technical presentation is incomplete or inaccurate; lacks care and professional standards. | Basic technical quality; noticeable errors or inconsistencies in content, formatting, or references. | Technically sound and carefully prepared, with appropriate terminology and generally professional presentation. | Highly accurate and polished; excellent technical detail, consistency, and professional presentation. |

**Wording inconsistency:** the four descriptions for **Content & technical Accuracy** describe originality and creativity rather than content/technical accuracy. Do not silently rewrite either the criterion or descriptors.

### Software — Total Out of 50 Marks

| Criterion (max) | Poor (0–2) | Satisfactory (3–5) | Good (6–8) | Excellent (9–10) |
| --- | --- | --- | --- | --- |
| Problem Definition and Relevance (10) | Problem is unclear, poorly defined, or lacks relevance; objectives are missing. | Identifies a relevant problem, but its scope, objectives, or justification are only partly clear. | Clearly defines a relevant problem, objectives, and intended users or beneficiaries. | Defines a significant, well-scoped problem with compelling justification, clear objectives, and strong user relevance. |
| Modern tool usage (10) | Poor structure; code is difficult to follow, inefficient, or lacks basic organization. | Basic structure and coding practices, but modularity, readability, or maintainability is limited. | Good structure, readable and modular code, and appropriate design practices. | Well-architected, efficient, maintainable software with excellent code quality and sound design decisions. |
| Software Design and Implementation (10) | Software is non-functional or major features are missing; implementation does not address the problem. | Some features work, but important functions are incomplete or unreliable. | Core features work as intended; implementation addresses the stated problem with minor issues. | Fully functional, reliable implementation; features work cohesively and effectively address the problem. |
| Innovation, Usability and Impact (10) | No meaningful innovation; difficult to use and offers little practical value. | Some useful or original features, but usability or expected impact is limited. | Shows useful innovation, good usability, and clear potential benefit to users. | Highly innovative and user-focused; delivers strong practical value and convincing potential impact. |
| Team work and lifelong learning (10) | Poor coordination; contribution is unclear and little evidence of independent learning. | Some collaboration and individual contribution; limited evidence of learning or initiative. | Effective collaboration with identifiable contributions; demonstrates initiative and learning. | Excellent coordination and balanced contributions; strong initiative, reflection, and ability to learn independently. |

**Wording inconsistency:** the descriptions for **Modern tool usage** discuss code structure, readability, maintainability, and software architecture. Confirm whether those descriptions are intended for this criterion.

### Hardware — Total Out of 50 Marks

| Criterion (max) | Poor (0–2) | Satisfactory (3–5) | Good (6–8) | Excellent (9–10) |
| --- | --- | --- | --- | --- |
| Understanding of Technical Concept and Engineering (10) | Technical concept is unclear or incorrect; demonstrates little understanding of engineering principles. | Basic concept is presented, but explanation of principles or design choices is incomplete. | Clear concept supported by sound engineering understanding and appropriate design choices. | Thorough command of the concept; engineering principles and design decisions are explained and justified convincingly. |
| Innovation and Problem-Solving (10) | No clear problem-solving approach or original contribution. | Basic solution with limited originality; addresses only part of the problem. | Demonstrates creative problem-solving and a useful improvement or adaptation. | Highly innovative solution; resolves the problem effectively through well-justified engineering choices. |
| Hardware Implementation and working (10) | Hardware is non-functional or incomplete; major components are missing or incorrectly integrated. | Partial implementation; some components function, but integration or reliability has notable issues. | Hardware works as intended with appropriate component integration and only minor issues. | Fully functional, reliable implementation with effective component integration and sound engineering execution. |
| Testing, Results and Validation (10) | No meaningful testing or evidence; results are absent or unreliable. | Limited testing; some results are provided but validation is incomplete. | Relevant tests are performed; results support functionality with reasonable technical validation. | Systematic testing with clear, convincing results; performance and functionality are thoroughly validated. |
| Demonstration with Professional attitude aspect (10) | Demonstration is incomplete; explanation is unclear and professional practices are not followed. | Basic demonstration and explanation; some difficulty communicating the design or following good practice. | Clear demonstration and explanation; handles the prototype appropriately and follows good technical practice. | Confident, well-structured demonstration; explains design and operation exceptionally well and follows professional engineering practice. |

### FYP — Total Out of 50 Marks

| Criterion (max) | Poor (0–2) | Satisfactory (3–5) | Good (6–8) | Excellent (9–10) |
| --- | --- | --- | --- | --- |
| Problem Analysis and Objectives (10) | Problem is unclear; little evidence of requirements analysis or system design. | Basic problem identified; requirements and design are partially explained. | Problem and requirements are clearly analyzed; design is appropriate with minor gaps. | Problem is well-defined; thorough requirements analysis and a complete, justified system design. |
| Project design and implementation (10) | Prototype or implementation is incomplete; little or no meaningful testing is demonstrated. | Basic implementation is demonstrated; limited testing with major gaps in results or validation. | Working implementation with relevant testing; results are mostly valid and explained. | Complete, reliable implementation; systematic testing and convincing validation of results. |
| Use of Modern Tools & techiques (10) | Tools, technologies, or methods are unsuitable or used ineffectively; little justification. | Basic tools are used, with limited proficiency or explanation of their selection. | Appropriate modern tools and technologies are used competently and justified. | Advanced and appropriate tools are selected, integrated, and used proficiently with clear justification. |
| Impact & deliveriable (10) | Limited consideration of users, societal impact, ethics, safety, or project planning. | Some relevant considerations identified, but treatment and project planning are basic. | Relevant societal, ethical, safety, and user considerations addressed; project is reasonably managed. | Strong evaluation of societal, ethical, safety, and user impacts; clear planning, milestones, and responsible execution. |
| Teamwork and Lifelong Learning (10) | Poor coordination; contribution is unclear and little evidence of independent learning. | Some collaboration and individual contribution; limited evidence of learning or initiative. | Effective collaboration with identifiable contributions; demonstrates initiative and learning. | Excellent coordination and balanced contributions; strong initiative, reflection, and ability to learn independently. |

The FYP sheet spells two criterion labels **“techiques”** and **“deliveriable”**. They are retained exactly as written.

## 5. Separate activity: PUBG Competition

Per the user's clarification, PUBG is a separately organized fun competition with teams, no judges, no academic projects, and no rubric-based evaluation. No PUBG teams or event details are present in the inspected files. It is excluded from the academic categories above and from the database's evaluation workflow.

## 6. Branding

The JPEG shows a circular white badge with a blue/cyan edge, a geometric blue/cyan interlocking mark, and the letters **SCE** in blue. The JPEG has a black rectangular background around the badge. The supplied files do not expand “SCE”. Preserve the original image, colors, and aspect ratio; do not crop, recolor, stretch, or redraw it.

## 7. Validation findings and required confirmation

- **Category labels:** use **Final Year Design Project** as the canonical category name. The guest PDF label **FYDP** and rubric label **FYP** are aliases for it, not separate categories.
- **Poster category capitalization:** the judge PDF says **Poster** while the rubric sheet uses **POSTER**; this appears to be capitalization only, but the portal should use one approved display label.
- **Judge/project scope:** the user has confirmed that every judge assigned to a category evaluates every academic project in that category. The database should derive this scope from category assignments and project categories. No separate hand-entered project assignment list is present or needed.
- **Project title wording:** preserve all titles as supplied. In particular, confirm the intended wording of “Hardware-Attested Out of Based Network Tap & Intrusion Detection Appliance” and “Scholar Sphere: An Multi-Model AI-Driven …”.
- **Rubric wording:** confirm the POSTER “Content & technical Accuracy” label versus its originality descriptions, the Software “Modern tool usage” descriptors, and the two FYP spelling issues. The supplied four bands imply whole-number scores; confirm whether fractional marks are disallowed before implementing score validation.
- **Student roster duplicates/conflicts:** the separate `students strength.docx` repeats roll numbers and has some different names under the same number. Examples include Batch 2024 `24F-CSE-024` with “Umer khan” and “Ekta Rani”; Batch 2025 `25F-CSE-013` with “Abdul Nafay Khan” and “Muhammad Yasir Ali”; Batch 2026 `26F-CSE-035` with “Muhammad Aayan” and “Haadiya Afnan”, and `26F-CSE-040` with two different names. Batch 2026 also has “Unknown” and numeric-only roll-number entries. Confirm against the registrar before importing members.
- **Possible roster/project overlap:** “Cyber security & digital privacy” appears in a student-name field with roll “Unknown” and resembles listed poster project “Cybersecurity & Digital Privacy”; confirm if the roster cell was mistakenly populated with the project title.
- **Participant mapping:** project-list member names and roll numbers are concatenated in cells without reliable delimiters. Do not load guessed name-to-roll pairings.
- **Accounts:** no individual judge login IDs, passwords, or names for the three teacher admins are supplied. Create no accounts or password data from these documents.
- **Event logistics:** the event PDF has no start/end time. Confirm the full venue wording and schedule before displaying them.
- **Scoring precision:** the sheets show integer ranges from 0 through 10; confirm the use of integer-only marks before finalizing score-entry behavior.
- **PUBG:** excluded from all academic evaluation records; any separate team roster would belong outside the academic workflow.

## Summary

The documents identify TECHVERSE 2.0 on 2 December 2026 at the Department of Computer System Engineering. The project register contains 44 academic projects: 11 Hardware, 10 Software, 12 Poster, and 11 Final Year Design Project. Three judges are assigned to each category. By the confirmed rule, this derives 33 Hardware, 30 Software, 36 Poster, and 33 Final Year Design Project pairs, for **132 expected judge/project pairs** in total. The four rubrics each have five 10-mark criteria and a 50-mark total. The separate batch roster has duplicate/conflicting roll-number data, and the project roster does not reliably pair member names with roll numbers. No PUBG records are included or treated as academic evaluation data.

## Organizer questions

1. Are the POSTER and Software rubric descriptions correctly paired with their criterion labels? Should the FYP typos be corrected in the authoritative rubric?
2. Are marks integer-only, as the rubric bands indicate, or may judges enter fractions?
3. Can the organizers provide a corrected member/roll-number roster and confirm the ambiguous roster entry?
4. What are the event start/end times and the exact venue wording?
5. What does **SCE** stand for, and is the current JPEG the approved web logo?
