-- Yusuf Aiman's page (/team/yusuf-aiman): a sharper bio, the "About this page" text (Markdown), six FAQ and the
-- page's SEO fields, written in the admin's own columns for Website → Team → Yusuf Aiman. Run in the SQL Editor of
-- the Omni project; running it again just writes the same text. It does not touch his photo or social links
-- (add the public LinkedIn, GitHub, Instagram and email in the admin: only profiles he wants shown).
-- Edit the wording in the admin afterwards, as with any other team member.

update public.web_team
set
  role = 'Founder',
  bio = $bio$Yusuf Aiman is the Founder of Omni Systems Technology, leading the company's strategic direction, technology development, and business initiatives. His interests span software engineering, information systems, digital innovation, and business strategy, with a focus on building practical solutions and connected digital ecosystems.$bio$,
  seo_title = 'Yusuf Aiman – Founder of Omni Systems Technology',
  seo_description = 'Meet Yusuf Aiman, Founder of Omni Systems Technology. Discover his work in software engineering, technology entrepreneurship, digital innovation, and business strategy.',
  focus_keyword = 'Yusuf Aiman',
  content = $content$Yusuf Aiman is the Founder of Omni Systems Technology, a Malaysian technology venture focused on software development, digital solutions, and technology innovation.

With an academic background in Information Technology (Information Systems) at Multimedia University, his interests lie at the intersection of technology, business, and innovation.

He is passionate about understanding how technology can solve real-world problems, improve organisational processes, and create new opportunities through digital transformation.

### Professional focus

His work and interests encompass several areas of technology and business:

- Software engineering and application development
- Information systems and enterprise solutions
- Business strategy and development
- Digital product innovation
- Technology entrepreneurship
- Digital transformation
- Artificial intelligence and emerging technologies

He approaches technology from both technical and business perspectives, emphasising practical implementation, functional design, and long-term value creation.

### Role at Omni Systems Technology

As the Founder of Omni Systems Technology, Yusuf is responsible for establishing the company's strategic direction and overseeing its technology and business development initiatives.

His responsibilities include:

- Corporate strategy and business development
- Software and digital product development
- Technology architecture and implementation
- Product strategy and innovation
- Marketing and commercial development
- Organisational and operational planning

Under his leadership, Omni Systems is developing two complementary business pillars: Technology Services and Digital Products.

These initiatives aim to deliver customised technology solutions while building proprietary digital products for individuals, professionals, and organisations.

### Vision and philosophy

Yusuf believes technology should serve a meaningful purpose beyond innovation itself.

His approach is built around understanding problems, identifying opportunities, and developing solutions that create practical value.

He is particularly interested in building scalable software products, connected digital ecosystems, and technology-driven businesses that can evolve alongside changing needs.

His long-term ambition is to contribute to the technology industry through entrepreneurship, continuous innovation, and the development of meaningful digital solutions.

### Connect with Yusuf

For business enquiries, technology collaborations, strategic partnerships, or professional discussions, feel free to get in touch through Omni Systems Technology.$content$,
  faqs = jsonb_build_array(
    jsonb_build_object('q', 'Who is Yusuf Aiman?', 'a', $a$Yusuf Aiman is the Founder of Omni Systems Technology, a Malaysian technology venture focused on software development, digital solutions, and technology innovation. He has an academic background in Information Technology (Information Systems) and interests spanning technology, entrepreneurship, and business strategy.$a$),
    jsonb_build_object('q', 'What does Yusuf Aiman do?', 'a', $a$He leads the strategic direction, technology initiatives, product development, and business development activities at Omni Systems Technology. His professional interests include software engineering, information systems, digital product development, and technology entrepreneurship.$a$),
    jsonb_build_object('q', 'What is Omni Systems Technology?', 'a', $a$Omni Systems Technology is a Malaysian technology company focused on developing digital products and delivering practical technology solutions. Its business activities are organised around Technology Services and Digital Products.$a$),
    jsonb_build_object('q', 'What are Yusuf Aiman''s areas of expertise?', 'a', $a$His areas of interest and working capabilities include software development, full-stack web development, information systems, UI/UX design, database management, digital marketing, business strategy, and technology innovation.$a$),
    jsonb_build_object('q', 'Is Yusuf Aiman available for business collaborations?', 'a', $a$Yes. Yusuf is open to exploring relevant business opportunities, technology collaborations, strategic partnerships, and software development initiatives through Omni Systems Technology.$a$),
    jsonb_build_object('q', 'How can I contact Yusuf Aiman?', 'a', $a$For professional enquiries, business discussions, or potential collaborations, visitors can contact Yusuf through the official Omni Systems Technology website and its designated communication channels.$a$)
  )
where slug = 'yusuf-aiman';
