-- Azim Ayub joins the team page (/team/azim-ayub and the cards on /about#team): role, bio, public links, the
-- "About this page" text (Markdown) and six FAQ, written into the admin's own columns for Website → Team.
-- Listed after Harris Iqmal, before Nasrul Hafiz; change the order in the admin if you prefer. Run in the SQL
-- Editor of the Omni project; running it again rewrites the same text. His photo is shown from the website
-- repo (/public/images/team) until it is uploaded in the admin (Team → Azim Ayub → Photo), which takes over.
-- No personal email or other private details: add only what he agrees to show.

insert into public.web_team (slug, name, initials, role, bio, links, focus_keyword, content, faqs, status, sort_order)
values (
  'azim-ayub', 'Azim Ayub', 'AA', 'Software Developer',
  $bio$Azim Ayub is a Software Developer at Omni Systems Technology, specialising in web and application development, AI-powered solutions, and creative technologies. He combines technical development capabilities with an interest in digital innovation and business development, focusing on building practical software solutions and emerging technology experiences.$bio$,
  $links$[
    {"platform": "website", "url": "https://astasolutions.my"},
    {"platform": "github", "url": "https://github.com/astaboyyye"}
  ]$links$::jsonb,
  'Azim Ayub',
  $content$Azim Ayub is a Software Developer at Omni Systems Technology with interests in software engineering, artificial intelligence, application development, and creative technologies.

He is currently pursuing a Bachelor of Computer Science (Honours) at Universiti Teknologi PETRONAS (UTP), Malaysia.

His technical interests span web development, desktop applications, AI-powered software, game development, and digital creative technologies.

With experience working on websites, applications, and digital tools, Azim is interested in transforming ideas into functional software solutions that address practical needs and improve digital experiences.

### Professional expertise

Azim's technical capabilities and interests cover several areas of software development and digital technology.

**Software and application development**

- Web development
- Application development
- C# and .NET development
- WinUI 3 desktop applications
- Full-stack development
- Game development

**Artificial intelligence and emerging technologies**

- AI-powered application development
- AI full-stack development
- Local AI integration
- Ollama and AI assistant tooling
- AI-driven software solutions

**Creative and visual technologies**

- Visual design
- Digital content development
- Visual effects and presentation
- Resolume VJ and visual production

**Business and commercial interests**

- Technology sales
- Digital solution consultation
- Business development
- Software product presentation
- Digital solution promotion

### Professional experience

Azim has gained practical experience through software development, freelance engagements, and creative technology projects.

**Software development, Rekaware Solutions**

He has experience contributing to website and application development projects, gaining exposure to practical software development requirements and implementation.

**Independent development projects**

He has developed web-based tools and applications, including an event lucky draw application, demonstrating his interest in building functional digital solutions for specific use cases.

**Freelance creative and proposal development**

He has also undertaken freelance design and proposal-related work, combining visual communication, creative development, and professional presentation.

### Role at Omni Systems Technology

At Omni Systems Technology, Azim is involved in development and sales-related activities, contributing to the company's technology initiatives and commercial opportunities.

His areas of contribution include:

- Web and application development
- AI-powered software development
- Desktop application development
- Technical research and experimentation
- Digital solution development
- Technology product demonstrations
- Business development and sales support
- Supporting the presentation and commercialisation of digital solutions

His combination of technical and commercial interests supports Omni Systems' broader objective of connecting software development with practical business requirements.

### Technology and innovation interests

Azim is particularly interested in exploring emerging technologies and developing software solutions that combine functionality with innovation.

His interests include AI-powered applications, local AI assistants, desktop software, game development, and creative digital experiences.

He is also interested in understanding how technology products can be positioned, presented, and delivered to meet business and customer requirements.

### Development philosophy

Azim believes technology development should combine technical functionality, creativity, and practical problem-solving.

He values continuous experimentation, exploring new technologies, and developing solutions that transform ideas into useful digital experiences.

His approach reflects an interest in both the engineering and commercial dimensions of technology.

### Connect with Azim

For software development discussions, technology collaborations, AI-related projects, or digital solution enquiries, visitors can explore his portfolio and GitHub profile or connect through Omni Systems Technology.$content$,
  jsonb_build_array(
    jsonb_build_object('q', 'Who is Azim Ayub?', 'a', $a$Azim Ayub is a Software Developer at Omni Systems Technology with interests in web development, application engineering, artificial intelligence, and creative technologies. He is currently pursuing a Bachelor of Computer Science (Honours) at Universiti Teknologi PETRONAS.$a$),
    jsonb_build_object('q', 'What is Azim Ayub''s role at Omni Systems Technology?', 'a', $a$Azim is involved in development and sales-related activities at Omni Systems Technology. His contributions include software development, technical exploration, AI-powered solutions, and supporting the commercialisation of digital products and services.$a$),
    jsonb_build_object('q', 'What are Azim Ayub''s technical specialisations?', 'a', $a$His technical interests include web and application development, C# and .NET, WinUI 3, AI-powered full-stack development, game development, and AI assistant tooling using technologies such as Ollama.$a$),
    jsonb_build_object('q', 'Does Azim Ayub have experience in software development?', 'a', $a$Yes. He has experience working on websites and applications at Rekaware Solutions, developing web-based tools such as an event lucky draw application, and undertaking independent development and freelance projects.$a$),
    jsonb_build_object('q', 'What are Azim Ayub''s interests beyond software development?', 'a', $a$Beyond software engineering, he is interested in artificial intelligence, digital solution sales, visual design, game development, and creative technologies, including VJ and visual content production using Resolume.$a$),
    jsonb_build_object('q', 'Where can I explore Azim Ayub''s work?', 'a', $a$Visitors can explore his personal portfolio at ASTA Solutions and his GitHub profile to learn more about his development interests and projects.$a$)
  ),
  'published', 35
)
on conflict (slug) do update set
  name = excluded.name, initials = excluded.initials, role = excluded.role, bio = excluded.bio, links = excluded.links,
  focus_keyword = excluded.focus_keyword, content = excluded.content, faqs = excluded.faqs, status = excluded.status;
