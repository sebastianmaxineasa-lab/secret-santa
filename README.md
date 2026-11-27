# Secret Santa

Un site mic pentru organizarea unui Secret Santa. Participanții se înscriu cu numele și un PIN. După ce organizatorul pornește tragerea, fiecare intră, apasă **Trage la sorți** și află cui îi face cadou.

Site-ul e static (merge pe GitHub Pages, gratuit), iar datele se salvează într-un Google Sheet al tău, prin Google Apps Script. Nu ai nevoie de server.

## Ce face

**Pagina participanților** (`index.html`)

- înscriere: nume, PIN ales de participant și, opțional, idei de cadouri;
- tragere la sorți: participantul își alege numele din listă, scrie PIN-ul și vede pe o etichetă numele persoanei căreia îi face cadou, împreună cu ideile ei de cadouri;
- oricine își poate actualiza ideile de cadouri, înainte și după tragere.

**Pagina organizatorului** (`admin.html`, protejată cu parolă)

- pornește tragerea, care închide înscrierile, sau o anulează, care redeschide înscrierile;
- editează titlul, bugetul, data și locul schimbului, mesajul pentru participanți;
- vede cine s-a înscris și cine a tras deja;
- resetează PIN-ul cuiva care l-a uitat și șterge participanți.

**Cum se face tragerea.** În momentul în care organizatorul o pornește, toți participanții sunt așezați la întâmplare într-un singur cerc, iar fiecare îi face cadou următorului. Astfel nimeni nu se poate trage pe sine, nu apar perechi reciproce (A face cadou lui B și B lui A) și tragerea nu se poate bloca la ultimul om. Butonul fiecărui participant îi dezvăluie doar numele care îi revine.

## Ce conține arhiva

```
index.html          pagina participanților
admin.html          pagina organizatorului
config.js           aici pui adresa scriptului Google (pasul 2)
assets/             stiluri, cod, fonturi
backend/Code.gs     codul pentru Google Apps Script (pasul 1)
```

Cât timp `config.js` nu are o adresă, site-ul merge în **modul demonstrativ**: datele rămân doar în browserul tău. Pagina organizatorului are atunci un buton care adaugă 6 participanți de test (PIN `1234`), iar parola este `demo`.

---

## Pasul 1. Google Sheet și Apps Script (cam 5 minute)

1. Intră pe [sheets.google.com](https://sheets.google.com) și creează o foaie nouă, de exemplu „Secret Santa 2026”.
2. Din meniu: **Extensii → Apps Script** (în engleză: *Extensions → Apps Script*).
3. Șterge codul care apare în fișierul `Code.gs` din editor și lipește în locul lui tot conținutul fișierului `backend/Code.gs` din arhivă.
4. Găsește rândul `var ADMIN_PASSWORD = 'schimba-ma';` și pune între ghilimele parola ta de organizator. Imediat sub el, la `EVENT_DEFAULTS`, sunt titlul și data schimbului de cadouri cu care pornește evenimentul („Joi, 17 decembrie, la masa festivă a Fundației”). Le poți schimba și mai târziu, de pe pagina organizatorului.
5. Salvează (Ctrl+S). În bara de sus, din lista de funcții, alege **setup** și apasă **Run**.
   Google îți cere autorizarea: *Review permissions* → alegi contul → apare „Google hasn't verified this app” → **Advanced** → **Go to … (unsafe)** → **Allow**. E normal: scriptul e al tău și are acces doar la această foaie.
   În foaie apar acum tab-urile **Participanți** și **Setări**.
6. Sus-dreapta: **Deploy → New deployment**. Apasă rotița de lângă *Select type* și alege **Web app**:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**

   Apasă **Deploy**.
7. Copiază adresa de la **Web app URL**. Se termină cu `/exec`.

> Dacă folosești un cont Google instituțional și nu găsești opțiunea **Anyone**, administratorul domeniului a restricționat-o. Atunci fă pașii de mai sus cu un cont Gmail personal.

## Pasul 2. Leagă site-ul de foaie

Deschide `config.js` într-un editor de text (Notepad e suficient) și lipește adresa între ghilimele:

```js
apiUrl: 'https://script.google.com/macros/s/AKfycb.../exec'
```

## Pasul 3. Publică site-ul pe GitHub Pages

1. Intră pe [github.com](https://github.com) (îți faci cont, dacă nu ai) → **New repository** → nume, de exemplu `secret-santa` → **Public** → **Create repository**.
2. Pe pagina nouă apasă **uploading an existing file** și trage în fereastră `index.html`, `admin.html`, `config.js`, `README.md` și folderul `assets`. Folderul `backend` nu e necesar pe site. Apasă **Commit changes**.
3. **Settings → Pages**. La *Source* alege **Deploy from a branch**, apoi *Branch*: **main**, folder **/ (root)** → **Save**.
4. După 1–2 minute site-ul apare la `https://NUMELE-TAU.github.io/secret-santa/`, iar pagina organizatorului la `https://NUMELE-TAU.github.io/secret-santa/admin.html`.

Adresa scriptului din `config.js` poate fi publică; parola de organizator stă doar în Apps Script. **Nu urca pe GitHub o copie a lui `Code.gs` în care ai scris parola.**

Orice altă găzduire pentru site-uri statice merge la fel (Netlify, Cloudflare Pages, serverul facultății): urci aceleași fișiere.

---

## Cum decurge jocul

1. Completezi detaliile pe pagina organizatorului (titlu, buget, data schimbului, un mesaj) și trimiți linkul participanților.
2. Participanții se înscriu. Îi vezi pe listă pe ambele pagini.
3. Când s-a înscris toată lumea, apeși **Pornește tragerea** pe pagina organizatorului.
4. Fiecare participant intră la **Trag la sorți**, își alege numele, scrie PIN-ul și află cui îi face cadou. Poate reveni oricând să vadă din nou.
5. Pe pagina organizatorului urmărești câți au tras deja.

## Bine de știut

- **Secretul.** Nici pagina organizatorului nu arată perechile, așa că poți juca și tu. Perechile stau în foaie, în coloana „Face cadou lui (ID)”, sub formă de coduri, nu de nume. Dacă participi, nu le căuta. PIN-urile sunt salvate doar ca amprentă criptografică (hash), nu în clar.
- **PIN uitat.** Pe pagina organizatorului: **Resetează PIN** lângă numele persoanei, apoi îi spui noul PIN.
- **Încercări greșite.** După 5 PIN-uri greșite la rând, contul acelui participant se blochează 15 minute.
- **Anularea tragerii** șterge perechile și redeschide înscrierile. La repornire se formează alte perechi, așa că anunță-i pe cei care au tras deja.
- **Ai modificat `Code.gs` după publicare?** Modificarea intră în vigoare abia după **Deploy → Manage deployments → creionul (Edit) → Version: New version → Deploy**. Adresa `/exec` rămâne aceeași.
- **Un eveniment nou** (anul viitor): fă o foaie nouă și repetă pasul 1, sau șterge rândurile din tab-ul „Participanți” și pune `open` la `state` în tab-ul „Setări”.

## Dacă ceva nu merge

| Mesaj | Ce verifici |
|---|---|
| „Nu mă pot conecta la server” | Adresa din `config.js` se termină cu `/exec`; la implementare ai ales *Who has access: Anyone*. |
| „Parola de organizator nu e setată” | Ai schimbat `ADMIN_PASSWORD` în Apps Script și ai făcut *New version* la implementare. |
| Pagina arată „Mod demonstrativ” | `config.js` de pe GitHub nu conține adresa. Editează-l direct pe GitHub (creionul) și salvează. |
| Modificările din `Code.gs` nu se văd | Vezi *New version* mai sus. |

---

Fonturi incluse: Bricolage Grotesque și Kalam, ambele sub licența SIL Open Font License (textele licențelor sunt în `assets/fonts`).
