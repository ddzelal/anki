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

Ovo je srce sistema. Matrica: **red = lekcija, kolona = grupa** (ispod imena grupe piše iz kog je kursa).

| polje | značenje |
|---|---|
| 🟩 zeleno ✓ | lekcija je otvorena toj grupi **sada** |
| 🟨 žuto ⏱ | otvoriće se **na upisani datum**, sama |
| ⬜ sivo | zatvoreno |

- **Klik na kvadratić** otvara ili zatvara lekciju.
- **Datum** pored kvadratića zakazuje otvaranje. Ostavi prazno = otvoreno odmah.
  Tako možeš unapred rasporediti ceo semestar i više se ne vraćati.

> **Zatvaranje lekcije ne oduzima napredak.** Student koji je već počeo tu lekciju nastavlja da
> ponavlja svoje reči. Zatvaranje samo sprečava da dobije **nove** reči iz nje.

---

## 3. Kursevi i grupe

Lista dolazi **uživo iz Moodle-a**. Izabereš kurs → vidiš njegove grupe.
Dugme `Otvori sve lekcije` je prečica kad praviš novu grupu — otvori sve, pa u Rasporedu
zatvori ono što još nije na redu.

> Grupe se **biraju iz liste, ne kucaju**. Zato ime grupe više ne može da se razmimoiđe sa Moodle-om —
> to je ranije bio čest uzrok da student ne vidi ništa.

**Novog studenta dodaješ u Moodle-u** (kurs → Participants → Groups). Kad sledeći put uđe u
kartice, aplikacija sama pokupi njegovu grupu.

---

## 4. Ko šta vidi

Kad se student požali, ovde dobiješ odgovor za deset sekundi: izabereš ga sa liste i vidiš
u kojim je grupama, koliko reči vidi, koliko ima za danas i napredak po lekcijama.

Gore stoje tri upozorenja koja vredi povremeno pogledati:
- koliko studenata **nije ni u jednoj grupi**
- koliko **grupa nema nijednu otvorenu lekciju**
- koliko **lekcija nema nijednu reč**

---

## 5. Podešavanja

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

1. U kartici **Ko šta vidi** proveri koliko studenata je bez grupe. Trenutno **196 studenata je
   upisano u kurs ali nije ni u jednoj grupi** — njih rasporedi u Moodle-u.
2. U **Rasporedu** otvori bar jednu lekciju svakoj grupi koja se koristi.
3. Tek onda prebaci režim.

Studenti koji su već učili **ne mogu izgubiti svoje reči** ni u jednom režimu — to je ugrađeno.
Ali student bez grupe neće dobijati **nove** reči dok ga ne rasporediš.

---

## 6. Šta se promenilo za studente

- Na dugmadima sada piše **kada se reč vraća** (`Ponovo 10min · Dobro 2d · Lako 4d`), pa student
  vidi posledicu pre klika. „Dobro" je sada glavno dugme.
- **Reč više ne može da nestane na mesece.** Ranije je „Lako" umeo da je odgurne i preko godinu dana.
- **Niz (🔥) prašta jedan propušten dan nedeljno** — ne pada više na nulu zbog jednog preskočenog dana.
- Kad sve odrade, dobiju dugme **„Vežbaj još"** umesto praznog ekrana.
- Postoji **„Poništi poslednju"** za slučajni klik.
- Ko otvori aplikaciju mimo Moodle-a dobija jasnu poruku da nije prijavljen.
