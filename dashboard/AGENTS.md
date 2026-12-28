# PrintHub

Pentru stilurile noi sau modificate folosește exclusiv utilitare Tailwind, inclusiv componenta Tailwind din React Email pentru mesaje. Păstrează în `app/globals.css` doar importurile și configurarea Tailwind. Clasele comune ale interfeței sunt în `app/ui.ts`.

Folosește componentele din versiunea instalată de HeroUI cu structura, variantele și dimensiunile oferite de bibliotecă. Păstrează spațierea și alinierea în containerele din jur. Evită reguli globale ori suprascrieri care schimbă forma, conturul, înălțimea sau indicatorii controalelor. Pentru Select folosește componenta comună ChoiceField. Verifică interacțiunile, tastatura și aspectul pe mobil și desktop în ambele teme, inclusiv deschiderea meniurilor în dialoguri și valorile trimise în formular.
