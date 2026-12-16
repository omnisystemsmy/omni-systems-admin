-- Hakim Zamri's and Harris Iqmal's pages (/team/hakim-zamri, /team/harris-iqmal): role, bio, public links, the
-- "About this page" text (Markdown) and six FAQ each, written into the admin's own columns for Website → Team.
-- Run in the SQL Editor of the Omni project; running it again writes the same text. Photos are not touched
-- (Harris's photo is added in the admin or from the website's /public/images/team folder, see the website repo).
-- Edit the wording in the admin afterwards, as with any other team member.

-- ---------------------------------------------------------------------------
-- Hakim Zamri
-- ---------------------------------------------------------------------------
update public.web_team
set
  role = 'Co-Founder & Backend Developer',
  initials = 'HZ',
  bio = $bio$Hakim Zamri is the Co-Founder and Backend Lead at Omni Systems Technology, specialising in backend architecture, systems engineering, and software development. He focuses on building secure, scalable infrastructure, developing reliable application systems, and engineering practical technology solutions.$bio$,
  focus_keyword = 'Hakim Zamri',
  links = $links$[
    {"platform": "github", "url": "https://github.com/kimzam30"},
    {"platform": "linkedin", "url": "https://linkedin.com/in/hakim-zamri-3686082b2"},
    {"platform": "website", "url": "https://nhako.com"},
    {"platform": "email", "url": "hakimzamri.omni@gmail.com"}
  ]$links$::jsonb,
  content = $content$Hakim Zamri is a software engineer specialising in full-stack development, backend engineering, and systems infrastructure. He is the Co-Founder and Backend Lead at Omni Systems Technology, where he contributes to the engineering and development of the company's digital platforms and technology ecosystem.

His technical interests span backend architecture, database engineering, application security, infrastructure management, and cross-platform software development.

He is particularly interested in building reliable, efficient, and scalable systems through practical engineering approaches and modern software technologies.

### Professional expertise

Hakim's technical capabilities cover several areas of software engineering and technology infrastructure.

**Backend engineering**

- Backend architecture and development
- Database design and management
- PostgreSQL and Supabase
- REST API development
- Authentication and authorisation
- Application security and data protection

**Software development**

- Full-stack web development
- Cross-platform desktop applications
- Mobile application development
- Native software development
- WebAssembly applications
- Open-source software development

**Infrastructure and DevOps**

- Linux server administration
- Docker and containerisation
- Infrastructure management
- CI/CD automation
- System monitoring and maintenance
- Backup and disaster recovery

**Artificial intelligence**

- Local AI and language models
- Retrieval-Augmented Generation (RAG)
- Offline speech recognition
- AI integration and automation

### Role at Omni Systems Technology

As Co-Founder and Backend Lead at Omni Systems Technology, Hakim contributes to the technical architecture, backend development, and engineering infrastructure supporting the company's digital products.

His responsibilities and contributions include:

- Designing and implementing backend architectures
- Developing database structures and security policies
- Implementing authentication and access-control systems
- Building and maintaining application APIs
- Developing automated software testing systems
- Strengthening application security and performance
- Supporting infrastructure and deployment workflows
- Collaborating on the development of proprietary digital products

He has contributed to the development of several platforms within the Omni Systems ecosystem, including Intrafluence, Kentra, and TrueSelf.

### Independent software development

Beyond his involvement with Omni Systems, Hakim founded Nhako, an independent software studio focused on developing practical, privacy-conscious, and cross-platform software products.

His projects include file transfer applications, browser-based utilities, desktop software, productivity tools, and locally operated AI assistants.

His development philosophy emphasises local-first architecture, privacy, reliability, open-source principles, and software accessibility.

### Engineering philosophy

Hakim believes good software engineering requires more than writing functional code. It involves designing reliable systems, maintaining strong security practices, ensuring performance, and creating technology that people can depend on.

He is driven by continuous experimentation, technical problem-solving, and the development of software solutions that address practical needs.

### Connect with Hakim

For software engineering discussions, technical collaborations, open-source projects, or technology-related opportunities, connect with Hakim through his professional profiles.$content$,
  faqs = jsonb_build_array(
    jsonb_build_object('q', 'Who is Hakim Zamri?', 'a', $a$Hakim Zamri is a software engineer and Co-Founder of Omni Systems Technology. He specialises in backend development, systems engineering, infrastructure management, and full-stack software development.$a$),
    jsonb_build_object('q', 'What is Hakim Zamri''s role at Omni Systems?', 'a', $a$He serves as Co-Founder and Backend Lead, contributing to backend architecture, database engineering, application security, and the development of Omni Systems' digital platforms.$a$),
    jsonb_build_object('q', 'What are Hakim Zamri''s technical specialisations?', 'a', $a$His technical specialisations include backend engineering, PostgreSQL, Supabase, TypeScript, Rust, Python, Linux infrastructure, Docker, API development, and software testing.$a$),
    jsonb_build_object('q', 'What is Nhako?', 'a', $a$Nhako is an independent software studio founded by Hakim Zamri. It focuses on developing cross-platform software, browser utilities, desktop applications, and privacy-conscious digital tools.$a$),
    jsonb_build_object('q', 'What projects has Hakim Zamri worked on?', 'a', $a$His projects include Intrafluence, Nhako Beam, Nhako Tools, WakeUp, Nhako Depot, NhakoCapture, Nhako Search, and various infrastructure and automation systems.$a$),
    jsonb_build_object('q', 'Is Hakim Zamri available for technical collaborations?', 'a', $a$For relevant software development opportunities, open-source collaborations, and technical partnerships, interested parties can connect with him through his professional profiles.$a$)
  )
where slug = 'hakim-zamri';

-- ---------------------------------------------------------------------------
-- Harris Iqmal
-- ---------------------------------------------------------------------------
update public.web_team
set
  role = 'Full-Stack Developer',
  initials = 'HI',
  bio = $bio$Harris Iqmal is a Full-Stack Developer specialising in web application development, frontend engineering, and backend systems. He focuses on building intuitive user interfaces, developing efficient software architectures, and implementing practical digital solutions that address real-world business and operational needs.$bio$,
  focus_keyword = 'Harris Iqmal',
  links = $links$[
    {"platform": "email", "url": "muhdharris9901@gmail.com"}
  ]$links$::jsonb,
  content = $content$Harris Iqmal is a Full-Stack Developer with an academic background in Computer Science, specialising in Software Engineering at Multimedia University, Cyberjaya.

He has experience in developing web applications, designing user interfaces, implementing backend systems, and building software solutions for different operational requirements.

His development experience includes working with modern web technologies, database systems, API integrations, and software architecture.

He is particularly interested in creating intuitive digital experiences, developing efficient application systems, and transforming business requirements into functional software solutions.

### Professional expertise

Harris's technical capabilities cover several areas of software development.

**Frontend development**

- React and Next.js
- Tailwind CSS
- Responsive web design
- User interface development
- React Hooks and Context API

**Backend development**

- Laravel
- Backend architecture
- MVC architecture
- Serverless functions
- RESTful API development
- OpenAI API integration

**Database management**

- PostgreSQL
- Supabase
- Database design and management
- Data integration

**UI/UX design**

- Figma
- Interface prototyping
- User experience design
- Web application prototyping

### Professional experience

Harris has gained experience across game development, system analysis, and full-stack software engineering.

**Game development, Game Taiko Sdn Bhd**

During his internship, he contributed to interactive game development projects using Spark AR and Unity.

His experience included gameplay programming, interactive experiences, interface design, and real-time optimisation.

**System analysis, 3TD Solutions Sdn Bhd**

He contributed to web system development activities, focusing on frontend design, UI/UX prototyping, and technical documentation.

His responsibilities included preparing Software Requirements Specifications (SRS) and supporting the alignment between system requirements and application design.

**Full-stack development, Omni Systems**

He contributed to the development of Kentra, a digital platform focused on personal identity and digital experiences.

His work involved improving frontend components, refining application architecture, troubleshooting API integrations, and implementing AI-powered features.

**Full-stack development, Voyage Logistic (M) Sdn Bhd**

He worked on developing a centralised management system designed to streamline financial and logistics operations.

The platform included customised modules for invoice management, bookings, and statements of account, helping consolidate operational information into a unified system.

### Role at Omni Systems Technology

Harris contributes to the development of digital applications and software solutions through his full-stack development capabilities.

His technical interests and contributions include:

- Developing responsive web interfaces
- Implementing frontend application components
- Developing backend functionalities
- Integrating APIs and external services
- Managing application databases
- Improving application performance
- Implementing AI-powered application features
- Supporting software development and system enhancement

### Development philosophy

Harris believes technology should make complex tasks simpler and more accessible.

His approach focuses on combining functional software engineering with thoughtful user interface design to develop applications that are practical, efficient, and easy to use.

He is committed to continuous learning, exploring emerging technologies, and improving his ability to build meaningful digital solutions.

### Connect with Harris

For software development discussions, technical collaborations, or professional opportunities, interested parties may connect through Omni Systems Technology.$content$,
  faqs = jsonb_build_array(
    jsonb_build_object('q', 'Who is Harris Iqmal?', 'a', $a$Harris Iqmal is a Full-Stack Developer with a background in Computer Science and Software Engineering. His interests include web development, application architecture, database management, and digital product development.$a$),
    jsonb_build_object('q', 'What is Harris Iqmal''s role at Omni Systems?', 'a', $a$Harris contributes to software development initiatives, particularly in frontend development, backend implementation, API integration, and application enhancement.$a$),
    jsonb_build_object('q', 'What technologies does Harris Iqmal work with?', 'a', $a$His technical experience includes Next.js, React, Laravel, Tailwind CSS, PostgreSQL, Supabase, RESTful APIs, and OpenAI integration.$a$),
    jsonb_build_object('q', 'What projects has Harris Iqmal worked on?', 'a', $a$His experience includes game development projects, web application development, system analysis, Kentra development, and a centralised management system for financial and logistics operations.$a$),
    jsonb_build_object('q', 'Does Harris Iqmal have experience in UI/UX design?', 'a', $a$Yes. He has experience using Figma for interface design and prototyping, as well as supporting the development of user-friendly web application interfaces.$a$),
    jsonb_build_object('q', 'Is Harris Iqmal available for software development collaborations?', 'a', $a$For relevant software development opportunities and technical collaborations, interested parties can contact Omni Systems Technology through its official website.$a$)
  )
where slug = 'harris-iqmal';
