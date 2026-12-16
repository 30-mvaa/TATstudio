/* Contenido inicial del sitio. El panel parte de aquí la primera vez;
   después, lo que guardes en el panel reemplaza estos valores. */
window.TAT_DEFAULTS = {
  hero: {
    lema: { es: 'De la idea a la web', en: 'From idea to website' },
    t1: { es: 'Tu próxima web,', en: 'Your next website,' },
    t2: { es: 'programada en tiempo real', en: 'coded in real time' },
    p: { es: 'En nuestro laboratorio diseñamos, programamos y publicamos sitios y sistemas a la medida: rápidos, bilingües y listos para Google.', en: 'In our lab we design, code and launch custom websites and systems: fast, bilingual and ready for Google.' }
  },
  contacto: { whatsapp: '593998662662' },
  redes: { facebook: '', instagram: '', tiktok: '', linkedin: '' },
  proyectos: [
    { name: 'FBG Wood Flooring Corp.', url: 'https://fbgwoodflooringcorp.com', img: 'fbg.webp',
      tag: { es: 'Sitio web bilingüe · Nueva York', en: 'Bilingual website · New York' },
      reto: { es: 'Necesitaba una web profesional para captar clientes en inglés y español, y una forma rápida de hacer presupuestos.', en: 'They needed a professional site to win clients in English and Spanish, plus a fast way to send estimates.' },
      sol: { es: 'Sitio bilingüe de 34 páginas, galería 3D con 32 fotos y 21 videos, y panel privado para comprobantes y presupuestos en PDF.', en: 'A 34-page bilingual site, a 3D gallery with 32 photos and 21 videos, and a private panel for PDF receipts and estimates.' },
      res: { es: 'Publicado en su dominio, verificado en Google Search Console y recibiendo contactos directos por WhatsApp.', en: 'Live on its own domain, verified in Google Search Console and receiving direct WhatsApp leads.' },
      tech: 'HTML/CSS/JS, Cloudflare Workers, Supabase, Telegram bot' },
    { name: 'A&A Wood Flooring, Inc.', url: 'https://aawoodfloorsinc.com', img: 'aa.webp',
      tag: { es: 'Sitio web bilingüe · NY, NJ y CT', en: 'Bilingual website · NY, NJ & CT' },
      reto: { es: 'Atender clientes en tres estados desde un solo sitio, sin perder visibilidad en cada zona.', en: 'Serve clients in three states from a single site without losing local visibility.' },
      sol: { es: 'Web en inglés y español con una página por estado y un formulario que llega directo a su correo.', en: 'An English and Spanish site with one page per state and a form that goes straight to their inbox.' },
      res: { es: 'Dado de alta en Google, Bing y Google Analytics, con sitemap aceptado y datos estructurados válidos.', en: 'Registered with Google, Bing and Google Analytics, with an accepted sitemap and valid structured data.' },
      tech: 'Cloudflare Worker, Email Routing, GA4, Schema.org' },
    { name: 'Teltec Net', url: '', img: 'teltec.webp',
      tag: { es: 'Sistema web · Proveedor de internet', en: 'Web system · Internet provider' },
      reto: { es: 'Un proveedor de internet necesitaba controlar su cartera de clientes y los cobros de cada mes.', en: 'An internet provider needed to manage its customer base and monthly billing.' },
      sol: { es: 'Sistema con módulo de clientes (crear, buscar, importar y exportar) y módulo de recaudación (pagos, deudas y estadísticas).', en: 'A system with a customer module (create, search, import, export) and a billing module (payments, debts, statistics).' },
      res: { es: 'Toda la gestión en un panel web con base de datos PostgreSQL.', en: 'All management in one web panel backed by PostgreSQL.' },
      tech: 'Next.js, Django, PostgreSQL' }
  ],
  testimonios: [],
  secciones: [],
  faq: [
    { cat: 'diseno', q: { es: '¿Cuánto tiempo toma hacer mi página web?', en: 'How long does it take to build my website?' }, a: { es: 'Depende del tamaño del proyecto: una página de presentación toma menos tiempo que un sitio con panel de administración o varios idiomas. Al cotizar te damos un cronograma por etapas.', en: 'It depends on the size of the project: a one-page site takes less time than a site with an admin panel or several languages. With your quote we give you a timeline by stages.' } },
    { cat: 'diseno', q: { es: '¿Mi web se verá bien en celulares?', en: 'Will my site look good on phones?' }, a: { es: 'Sí. Diseñamos pensando primero en el celular y probamos el sitio en distintos tamaños de pantalla antes de publicarlo.', en: 'Yes. We design mobile-first and test the site on different screen sizes before launch.' } },
    { cat: 'diseno', q: { es: '¿Puedo ver el diseño antes de que lo programen?', en: 'Can I see the design before you code it?' }, a: { es: 'Sí. Te mostramos la propuesta visual y la ajustamos contigo antes de escribir el código.', en: 'Yes. We show you the visual proposal and adjust it with you before writing any code.' } },
    { cat: 'desarrollo', q: { es: '¿Pueden hacer mi web en dos idiomas?', en: 'Can you build my site in two languages?' }, a: { es: 'Sí. Sitios como FBG Wood Flooring y A&A Wood Flooring tienen versión completa en inglés y en español.', en: 'Yes. Sites like FBG Wood Flooring and A&A Wood Flooring have full English and Spanish versions.' } },
    { cat: 'desarrollo', q: { es: '¿Hacen sistemas además de páginas web?', en: 'Do you build systems as well as websites?' }, a: { es: 'Sí: paneles de administración, generación de comprobantes y presupuestos en PDF, y sistemas de gestión de clientes y cobros como el de Teltec Net.', en: 'Yes: admin panels, PDF receipts and estimates, and customer and billing systems like the one for Teltec Net.' } },
    { cat: 'desarrollo', q: { es: '¿Cómo me llegan los mensajes de mis clientes?', en: 'How do my clients’ messages reach me?' }, a: { es: 'Con formularios y botones que abren WhatsApp con el mensaje ya escrito, o que envían los datos a tu correo.', en: 'Through forms and buttons that open WhatsApp with the message already written, or that send the details to your email.' } },
    { cat: 'seo', q: { es: '¿Mi página aparecerá en Google?', en: 'Will my site show up on Google?' }, a: { es: 'Dejamos el sitio preparado: Search Console, sitemap, datos estructurados y ficha de Google Business. El posicionamiento llega con el tiempo y nadie puede garantizar una posición.', en: 'We set everything up: Search Console, sitemap, structured data and a Google Business profile. Rankings take time and nobody can guarantee a position.' } },
    { cat: 'seo', q: { es: '¿Incluye dominio y hosting?', en: 'Are domain and hosting included?' }, a: { es: 'Te ayudamos a registrar el dominio, configurar el DNS y el certificado SSL, y publicar el sitio, por ejemplo en Cloudflare.', en: 'We help you register the domain, set up DNS and SSL, and publish the site, for example on Cloudflare.' } },
    { cat: 'cuentas', q: { es: '¿Cuánto cuesta una página web?', en: 'How much does a website cost?' }, a: { es: 'Depende del alcance: número de páginas, idiomas, sistemas y funciones. Usa el cotizador o cuéntanos tu proyecto en el formulario y te enviamos el precio.', en: 'It depends on scope: number of pages, languages, systems and features. Use the quote tool or tell us about your project and we send you the price.' } },
    { cat: 'cuentas', q: { es: '¿Las cuentas y el dominio quedan a mi nombre?', en: 'Are the accounts and domain in my name?' }, a: { es: 'Recomendamos que el dominio, el hosting y las cuentas de Google queden a tu nombre, con acceso para nosotros para dar soporte.', en: 'We recommend that the domain, hosting and Google accounts are in your name, with access for us to provide support.' } },
    { cat: 'soporte', q: { es: '¿Qué recibo al terminar el proyecto?', en: 'What do I get when the project is done?' }, a: { es: 'Tu sitio publicado y una documentación con las cuentas, los servicios usados y cómo se hacen los cambios.', en: 'Your live site plus documentation of the accounts, the services used and how changes are made.' } },
    { cat: 'soporte', q: { es: '¿Puedo pedir cambios después de publicar?', en: 'Can I request changes after launch?' }, a: { es: 'Sí. Escríbenos y actualizamos textos, fotos, videos o funciones según lo que necesites.', en: 'Yes. Write to us and we update text, photos, videos or features as you need.' } }
  ]
};
