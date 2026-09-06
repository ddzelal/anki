# Ulum — Arapske kartice · Priručnik za administratora

Studenti uče arapske reči karticama koje otvaraju iz Moodle-a. Sve što kontrolišeš je
**u samoj aplikaciji**, u admin panelu. Google Sheet se više ne koristi.

Panelu se pristupa tako što uđeš u kartice kroz Moodle, pa u meniju (≡) izabereš **Admin panel**.
Vidi ga samo tvoj nalog.

---

## 1. Reči

Levo su lekcije, desno reči te lekcije.

- **Dodavanje jedne reči** — upiši arapski i prevod, pa `Dodaj`.
- **Izmena** — klikni u polje, ispravi, klikni van polja. Čuva se odmah.
  > Ispravka teksta **ne briše napredak studenata**. Slobodno dodaj harekete ili ispravi tipfeler.
- **Brisanje** — dugme `✕` **arhivira** reč: nestaje studentima iz opticaja, ali se njihov
  dosadašnji napredak čuva. Pravo brisanje ne postoji, i to je namerno.
- **Više reči odjednom** — otvori „Nalepi više reči odjednom" i nalepi iz Excela
  (jedan red = jedna reč, arapski i prevod razdvojeni tabom). Duplikati se same preskaču.
- **Nova lekcija** — polje ispod spiska lekcija.

---

## 2. Raspored — ko šta i kada vidi

**Jedna grupa, jedan ekran.** Ceo posao je u tri koraka:

**1. Izaberi kurs** iz padajuće liste → **2. izaberi grupu** → **3. reci dokle je stigla.**

Kontrola ide u tri nivoa finoće — koristi najgrublji koji ti posao dozvoljava:

### Nivo 1 — cele lekcije odjednom (svakodnevni potez)

Jedan izbor: **„Otvoreno do: `Lekcija 5`"**. To otvori lekcije 1–5 i zatvori ostale.
Kad grupa napreduje, promeniš na `Lekcija 6` i gotovo.

> Ovo je grubi potez: postavlja **cele lekcije** i poništava reči izabrane pojedinačno.

### Nivo 2 — pojedinačna lekcija (prekidač)

Spisak lekcija ispod ima prekidač po lekciji, za izuzetke — ako nekoj grupi treba baš
određena lekcija van niza, uključi je ručno.

Pored svake otvorene lekcije je i **polje za datum**: upiši datum i lekcija se otvara sama
tog dana (dotle piše „čeka"). Prazno = otvoreno odmah. Tako možeš unapred rasporediti ceo
semestar i više se ne vraćati.

### Nivo 3 — pojedinačne reči (ono što je Sheet imao)

Pored svake lekcije stoji **„izaberi reči"**. Otvori ga i dobiješ kvačicu po reči, baš kao
kolona po grupi u starom Sheet-u — samo za jednu grupu i jednu lekciju odjednom, pa je pregledno.
Ima `Sve`, `Nijedna` i pretragu, a lekcija onda u spisku piše **žuto: `42 od 78 reči`**.

Kada je to korisno: grupa treba samo prvi deo lekcije; ili joj daš baš određene reči
iz kasnije lekcije pre ostalih.

> **Razlika koju vredi znati.** Ako je **cela** lekcija otvorena, reč koju dodaš sutra u nju
> ta grupa **dobija automatski**. Ako si birao pojedinačne reči, dobija **tačno one koje si
> kvačirao** — nova reč se ne uvlači sama. Zato: kvačiraj `Sve` kad hoćeš celu lekciju,
> nemoj ručno da čekiraš svih 78.

> Kursevi i grupe se čitaju **uživo iz Moodle-a** — biraš iz liste, ništa se ne kuca.
> Zato ime grupe više ne može da se razmimoiđe sa Moodle-om, što je ranije bio čest
> uzrok da student ne vidi ništa.

> **Zatvaranje lekcije ne oduzima napredak.** Student koji je već počeo tu lekciju nastavlja
> da ponavlja svoje reči. Zatvaranje samo sprečava da dobije **nove** reči iz nje.

Na dnu je „Pregled svih grupa" — ko koliko **celih** lekcija ima otvoreno, za brzu proveru.
Grupe kojima si birao pojedinačne reči tu se ne broje; njih vidiš kad ih izabereš gore.

**Novog studenta dodaješ u Moodle-u** (kurs → Participants → Groups). Kad sledeći put uđe u
kartice, aplikacija sama pokupi njegovu grupu.

---

## 3. Ko šta vidi

Kad se student požali, ovde dobiješ odgovor za deset sekundi: izabereš ga sa liste i vidiš
u kojim je grupama, koliko reči vidi, koliko ima za danas i napredak po lekcijama.

Gore stoje tri upozorenja koja vredi povremeno pogledati:
- koliko studenata **nije ni u jednoj grupi**
- koliko **grupa nema nijednu otvorenu lekciju**
- koliko **lekcija nema nijednu reč**

---

## 4. Podešavanja

| podešavanje | šta radi |
|---|---|
| **Novih reči dnevno** | koliko NOVIH reči student dobija dnevno (ponavljanja su neograničena) |
| **Najduži interval (dana)** | koliko najduže reč sme da „nestane". Preporuka: 90 |
| **Ciljana retencija** | koliko procenata reči treba da pogodi kad dođu na red. 0.90 za jezike |
| **Vežbaj još — dana unapred** | kad student sve odradi, koliko dana unapred sme da povuče |
| **Režim pristupa** | ⚠️ vidi ispod |

### Režim pristupa — jedino podešavanje koje traži oprez

- **`Otvoreno svima`** (trenutno uključeno) — grupe se ignorišu, svaki student vidi sve reči.
- **`Po grupama`** — primenjuje se raspored iz kartice Raspored.

**Pre nego što prebaciš na „Po grupama":**

1. U kartici **Ko šta vidi** proveri koliko studenata je bez grupe — u septembru 2026 ih je bilo
   preko 150. Njih rasporedi u Moodle-u pre prebacivanja.
2. U **Rasporedu** otvori bar jednu lekciju svakoj grupi koja se koristi.
3. Tek onda prebaci režim.

Studenti koji su već učili **ne mogu izgubiti svoje reči** ni u jednom režimu — to je ugrađeno.
Ali student bez grupe neće dobijati **nove** reči dok ga ne rasporediš.

---

## 5. Šta se promenilo za studente

- Na dugmadima sada piše **kada se reč vraća** (`Ponovo 10min · Dobro 2d · Lako 4d`), pa student
  vidi posledicu pre klika. „Dobro" je sada glavno dugme.
- **Reč više ne može da nestane na mesece.** Ranije je „Lako" umeo da je odgurne i preko godinu dana.
- **Niz (🔥) prašta jedan propušten dan nedeljno** — ne pada više na nulu zbog jednog preskočenog dana.
- Kad sve odrade, dobiju dugme **„Vežbaj još"** umesto praznog ekrana.
- Postoji **„Poništi poslednju"** za slučajni klik.
- Ko otvori aplikaciju mimo Moodle-a dobija jasnu poruku da nije prijavljen.
