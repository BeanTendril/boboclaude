# Tasmeer Multi a telefonról: a PC beállítása

> Egyszerűbb út: az alkalmazásban **Settings > Connect phone...** lépésről lépésre végigvisz (Tailscale-lel nem kell domain, Caddy és port). Ez a lap a saját domaines, Caddy-s út.

Ezzel éred el a Windows PC-den futó Tasmeer Multit az Android-alkalmazásból, mobilneten is. A parancsokat te futtatod; semmi nem történik magától.

```
telefon --HTTPS, 443--> router --> Caddy a PC-n --csak /m/...--> Tasmeer Multi (127.0.0.1:7879)
```

A példákban `tasmeer.example.com` áll: mindenhol a saját nevedet írd. A szkriptek a `deploy\windows` mappában vannak.

**Két ablak kell.** A *sima* PowerShell a szkriptekhez, a *rendszergazdai* csak ott, ahol külön írom. A sima ablakban először:

```powershell
cd C:\a\tasmeer-multi\mappaja\deploy\windows
Set-ExecutionPolicy -Scope Process Bypass -Force    # csak erre az ablakra szól
```

Bármelyik módosító szkript végére írhatod, hogy `-WhatIf`: akkor csak megmutatja, mit tenne.

## 1. Előbb nézd meg: van-e saját nyilvános címed (CGNAT)

A szolgáltatók gyakran több előfizetőt tesznek egy cím mögé. Ilyenkor a port továbbítása hiába van jól beállítva.

1. Nézd meg a router oldalán a WAN (internet) IPv4-címet.
2. Nézd meg a nyilvános címedet, például a <https://api.ipify.org> oldalon.

| A router WAN-címe | Mit jelent |
|---|---|
| ugyanaz, mint a nyilvános | rendben, jöhet a 2. lépés |
| `100.64.0.0` - `100.127.255.255` | CGNAT |
| `10.x.x.x`, `172.16.x.x` - `172.31.x.x`, `192.168.x.x` | van előtte még egy router (például a szolgáltató modeme: azon is továbbíts, vagy kérd bridge módba), vagy CGNAT |
| más nyilvános cím | CGNAT, vagy VPN van bekapcsolva |

A végső próba mindig a mobilnet (8. lépés). CGNAT esetén a lehetőségek a lap végén vannak.

## 2. Név és állandó cím

- **Név.** Saját domainnél vegyél fel egy `A` rekordot a nyilvános címedre, rövid (300 mp) TTL-lel. Ha a címed időnként változik, kell dinamikus DNS is: sok router tudja, vagy használj egy DDNS-szolgáltatót (például DuckDNS), és az ott kapott nevet.
- **`AAAA` (IPv6) rekord csak akkor legyen**, ha az IPv6-ot is beállítod. A rossz `AAAA` miatt a telefon nem talál ide.
- **A név nyilvános lesz:** minden tanúsítvány neve bekerül egy bárki által olvasható naplóba. Ne legyen benne semmi személyes.
- **A PC címe a routerben legyen állandó:** a DHCP-beállításoknál foglalj (reservation) egy címet a PC-nek, például `192.168.1.50`.

## 3. Az új alkalmazás telepítése

A mostani telepített változat még nem ismeri a telefont. Az új build a projekt mappájában az `npm install`, majd az `npm run dist` után a `dist\win-unpacked` mappában lesz.

1. Várd meg, amíg a futó válaszok elkészülnek, és zárd be a Tasmeer Multit. A szkript nem zárja be: ha nyitva van, szól és megáll.
2. `.\install-app.ps1 -Build C:\a\tasmeer-multi\mappaja\dist\win-unpacked`

A régi változat megmarad mellette (`Tasmeer Multi.old-<dátum>`). Vissza: `.\install-app.ps1 -Undo`. Az adataidhoz (`%APPDATA%\Tasmeer Multi`) egyik sem nyúl. A telefon fájljai `-Undo` után is ott maradhatnak, a régi változatot nem zavarják; a `mobile-attached.jsonl` fájlt külön se töröld. A szkript csak olyan buildet enged fel, amely ismeri a Claude-fiók zárolását.

## 4. A telefonos mód bekapcsolása

```powershell
.\tasmeer-host.ps1 on -PublicHost tasmeer.example.com
.\tasmeer-host.ps1 start        # ablak nélkül indul; ha megnyitod az alkalmazást, ugyanaz a folyamat kap ablakot
.\tasmeer-host.ps1 status
```

Ebben a módban az ablak bezárása nem állítja le az alkalmazást. Leállítani a `stop` paranccsal lehet; ez a készülő válaszokat is megszakítja.

- **Induljon magától bejelentkezéskor:** `.\tasmeer-host.ps1 signin-on`, vissza: `signin-off`. Újraindítás (például Windows-frissítés) után addig nem érhető el, amíg be nem jelentkezel.
- **Alvó PC-t nem ér el a telefon.** Gépház > Rendszer > Energiaellátás: hálózatról az alvás legyen „Soha”.

## 5. Caddy: a kapu a PC-n

A Caddy adja a HTTPS-t, magától kér és újít tanúsítványt. Csak a `/m/` kezdetű kéréseket engedi az alkalmazáshoz, minden másra 404 a válasz.

**Letöltés ellenőrzéssel** (sima ablak; a legfrissebb szám: <https://github.com/caddyserver/caddy/releases>, a mintát a 2.11.9 változattal próbáltuk):

```powershell
$v = '2.11.9'; $zip = "caddy_${v}_windows_amd64.zip"; $sums = "caddy_${v}_checksums.txt"
$dir = Join-Path $env:TEMP "caddy-$v"; $null = New-Item -ItemType Directory -Force $dir; $ProgressPreference = 'SilentlyContinue'
foreach ($f in $zip, $sums) { Invoke-WebRequest "https://github.com/caddyserver/caddy/releases/download/v$v/$f" -OutFile "$dir\$f" -UseBasicParsing }
$want = ((Get-Content "$dir\$sums") -match "  $([regex]::Escape($zip))$" -split ' ')[0]
if ($want -and (Get-FileHash "$dir\$zip" -Algorithm SHA512).Hash -eq $want) { Expand-Archive "$dir\$zip" "$dir\caddy"; "JO: $dir\caddy" } else { 'NEM EGYEZIK: ne hasznald, toltsd le ujra' }
```

**Telepítés** (rendszergazdai ablak). Az első két sorban a saját értékeid álljanak: a név, és a `deploy\windows` mappa.

```powershell
$name = 'tasmeer.example.com'
$from = 'C:\a\tasmeer-multi\mappaja\deploy\windows'
$v = '2.11.9'; $exe = 'C:\Program Files\Caddy\caddy.exe'; $conf = 'C:\Program Files\Caddy\Caddyfile'; $data = 'C:\ProgramData\Caddy'
$null = New-Item -ItemType Directory -Force 'C:\Program Files\Caddy', $data
Copy-Item "$env:TEMP\caddy-$v\caddy\caddy.exe" $exe
# Itt lesz a tanusitvany kulcsa: csak a rendszer, a rendszergazdak es a Caddy fiokja (LocalService) ferjen hozza
icacls $data /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-19:(OI)(CI)M'
(Get-Content "$from\Caddyfile") -replace 'tasmeer\.example\.com', $name | Set-Content $conf -Encoding Ascii
& $exe validate --config $conf
```

Az utolsó sor vége `Valid configuration` legyen. Ha a rendszergazdai ablak másik felhasználóé, a `$env:TEMP` helyett írd ki a letöltés mappáját.

**Induljon a Windowsszal** (rendszergazdai ablak), korlátozott fiókkal, bejelentkezés nélkül is. Itt még csak létrejön, elindítani a 7. lépésben kell:

```powershell
$null = New-Service -Name caddy -DisplayName 'Caddy (Tasmeer Multi)' -StartupType Automatic -BinaryPathName "`"$exe`" run --config `"$conf`""
Get-CimInstance Win32_Service -Filter "Name='caddy'" | Invoke-CimMethod -MethodName Change -Arguments @{ StartName = 'NT AUTHORITY\LocalService'; StartPassword = '' }
```

A `ReturnValue` legyen `0`. Ha más, ne indítsd el.

- A `Caddyfile` módosítása után: `Restart-Service caddy`.
- Naplók: `C:\ProgramData\Caddy\logs`. A fájlok egyszer használható jegyei és a fejlécek nem kerülnek bele, a látogatók IP-címe igen.

## 6. Tűzfal és router

**Windows tűzfal** (rendszergazdai ablak). Csak a Caddy, csak a 443, csak privát hálózaton:

```powershell
New-NetFirewallRule -DisplayName 'Caddy 443 (Tasmeer Multi)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 443 -Program 'C:\Program Files\Caddy\caddy.exe' -Profile Private
Get-NetConnectionProfile    # a NetworkCategory az otthoni halozaton Private legyen
```

Ha `Public`, a Gépház > Hálózat és internet alatt állítsd az otthoni hálózatot „Privát hálózat”-ra.

**Router.** Továbbítsd (port forwarding) a **külső 443-as TCP portot** a PC állandó címére, a 443-asra.

- **A 80-as nem kell:** a minta a tanúsítványt is a 443-ason kéri. Csak akkor kellene, ha a `Caddyfile`-ból kiveszed a `disable_http_challenge` sort.
- **Soha ne továbbítsd a 7879-et**, és ne tedd a PC-t DMZ-be. Távoli asztalt (3389) se nyiss ki.

## 7. Indítás és ellenőrzés a PC-ről

Rendszergazdai ablakban: `Start-Service caddy`. Csak most, mert a tanúsítványhoz a névnek és a 443-as portnak már működnie kell. Várj egy percet, aztán a sima ablakban:

```powershell
.\check.ps1
```

Csak olvas. `OK`: jó, `BAD`: javítani kell, `?`: innen nem dönthető el. A nyilvános címedet az `api.ipify.org` oldaltól kérdezi meg, és ezt előtte kiírja; `-NoPublicAddress` kapcsolóval kihagyja.

## 8. Ellenőrzés kívülről

A telefonon **kapcsold ki a Wi-Fi-t**, és nyisd meg a böngészőben:

- `https://tasmeer.example.com/m/health` válasza: `{"ok":true,"api":1}`, figyelmeztetés nélkül
- `https://tasmeer.example.com/` válasza: 404 (üres vagy hibaoldal)

## 9. Az alkalmazás a telefonra

Android 9 vagy újabb kell. Az APK a projekt mappájában van: `android\app\build\outputs\apk\release\app-release.apk`

1. **Ellenőrizd a PC-n**, hogy ugyanaz a fájl, amelyik elkészült: a kapott érték egyezzen az elkészüléskor megadott SHA-256 értékkel.

   ```powershell
   Get-FileHash C:\a\tasmeer-multi\mappaja\android\app\build\outputs\apk\release\app-release.apk -Algorithm SHA256
   ```

2. **Másold a telefonra** USB-kábellel (a telefonon: „Fájlátvitel”), vagy a saját tárhelyeden át. Nyilvános linket ne készíts hozzá.
3. **Nyisd meg a telefon Fájlok alkalmazásában.** Az Android megkérdezi, telepíthet-e ez az alkalmazás ismeretlen appokat: csak ennek az egynek engedd meg.
4. **Telepítés után vedd vissza az engedélyt:** Beállítások > Alkalmazások > Különleges hozzáférés > Ismeretlen appok telepítése (a menü neve telefononként kicsit más). Az APK-t törölheted a telefonról.

**Frissítés:** az új APK-t ugyanígy telepítsd a régire, ne töröld előtte a régit. Ez csak akkor megy, és a párosítás csak akkor marad meg, ha az új ugyanazzal a kulccsal van aláírva. A kulcs a PC-n a `%USERPROFILE%\.tasmeer-android` mappában van: **készíts róla mentést, és soha ne add oda senkinek**. Ha elvész, a régi alkalmazást törölni kell a telefonról, és újra párosítani.

## 10. A telefon párosítása

1. `.\tasmeer-host.ps1 pair`: kapsz egy egyszer használható kódot, 10 percig jó.
2. A telefonon írd be a címet és a kódot.
3. Mindkét helyen ugyanaz a **hat számjegy** áll? Csak akkor írj `y`-t. Ha eltér, valaki más próbálkozik: `n`.

Ha közben bezártad az ablakot: `.\tasmeer-host.ps1 devices`, majd `.\tasmeer-host.ps1 confirm <azonosító>`.

## Elveszett telefon

```powershell
.\tasmeer-host.ps1 devices
.\tasmeer-host.ps1 remove <azonosító>
```

A telefon azonnal lekapcsolódik, és csak új kóddal jöhet vissza. Tedd meg gyorsan: aki a feloldott telefont kezeli, az a chatjeidnek is írhat. Másik párosított telefonról is eltávolítható. Ha nem vagy a PC-nél, és más mód nincs, töröld a név `A` rekordját vagy a továbbítást a routerben.

## Kikapcsolás

- **Csak a telefonos elérés:** `.\tasmeer-host.ps1 off`, `.\tasmeer-host.ps1 stop`, `.\tasmeer-host.ps1 signin-off`. Az alkalmazás ezután úgy működik, mint régen. Az adatmappából ehhez semmit nem kell törölni.
- **Az út is:** töröld a továbbítást a routerben és a DNS-rekordot, majd rendszergazdai ablakban:

```powershell
Stop-Service caddy; sc.exe delete caddy
Remove-NetFirewallRule -DisplayName 'Caddy 443 (Tasmeer Multi)'
```

A `C:\Program Files\Caddy` és a `C:\ProgramData\Caddy` mappa ezután törölhető.

## Mentés: a telefon fájljai az adatmappában

Az `%APPDATA%\Tasmeer Multi` mappában vannak. Mentéskor az egész mappát másold, bezárt alkalmazás mellett, és tartsd bizalmasan: a telefonok kulcsai is benne vannak.

| Fájl | Mi van benne |
|---|---|
| `mobile-host.json` | a telefonos mód beállítása |
| `devices.json` | a párosított telefonok és a kulcsuk |
| `mobile-ids.json` | ebből készül a fájlok és mappák azonosítója |
| `mobile-sends.json` | mely üzenetek mentek már el, hogy egy se menjen kétszer |
| `mobile-marks.json` | fiókváltások és hibák a chatekben |
| `mobile-attached.jsonl` | mely üzenetekhez csatolt tényleg fájlt az alkalmazás |
| `mobile-host.log` | napló; ez törölhető |

- **A naplón kívül egyiket se töröld, se külön, se együtt.** A `mobile-attached.jsonl` nélkül a régi üzenetek csatolt fájljai eltűnnek a telefonról; ha a többi `mobile-` fájllal együtt törlöd, az alkalmazás a telefonról régebben beírt szöveget is valódi csatolmánynak veheti.
- **Régi mentés visszaállítása után** nézd meg: `.\tasmeer-host.ps1 devices`. Az azóta eltávolított telefon is visszakerülhet; távolítsd el újra.

## Ha CGNAT mögött vagy

| Megoldás | Mit jelent | Ki láthatja a tartalmat | Tanúsítvány |
|---|---|---|---|
| **Nyilvános IPv4-cím a szolgáltatótól** | Kérd meg őket, néha díja van. Utána ez az útmutató változatlanul jó. Ezzel kezdd | csak te | Caddy, ahogy fent |
| **IPv6** | `AAAA` rekord a PC IPv6-címére, és a routerben engedély a 443-ra (nem továbbítás). A mobilszolgáltatónak is adnia kell IPv6-ot, és a cím változhat | csak te | Caddy, ahogy fent |
| **Magánhálózat, például Tailscale** | Az alkalmazása kell a PC-re és a telefonra is. Nincs nyitott port, idegen el sem éri. Caddy és router nem kell | csak te; a szolgáltató az eszközeid nevét és kapcsolatait látja | a `gép.hálózat.ts.net` névre, a PC-n végződik; a név nyilvános naplóba kerül |
| **Alagút (tunnel), például Cloudflare** | Kifelé menő kapcsolat, nyitott port nem kell | **a szolgáltató is**: nála végződik a HTTPS, onnan olvasható a chat | a szolgáltatóé |

Tailscale-lel a `gép.hálózat.ts.net` nevet add meg a 4. lépésben (a 2., 5. és 6. lépés kimarad), majd: `tailscale serve --bg 7879`, vissza: `tailscale serve reset` (ez minden serve-beállítást töröl). Az alagutat és a Tailscale-t ezzel az alkalmazással még nem próbáltuk ki.

## Ha nem megy

Haladj belülről kifelé: `.\check.ps1`, és az első `BAD` sort javítsd.

| Mit látsz | Mi lehet |
|---|---|
| `start`: „is open already” | az alkalmazás a bekapcsolás előtt indult: zárd be, aztán `start` |
| `start`: „did not start” | az ok: `%APPDATA%\Tasmeer Multi\mobile-host.log`. Gyakran foglalt a port: `on -Port 7880`, és a `Caddyfile`-ban is írd át |
| nincs tanúsítvány | a név rossz címre mutat, vagy a 443 nem ér ide; az ok: `C:\ProgramData\Caddy\logs\caddy.log`. Előbb javítsd ki, utána egyszer `Restart-Service caddy`. Ne indítgasd sokszor: a kiállító korlátozza a próbálkozásokat |
| a Caddy nem indul | más program ül a 443-ason: `Get-NetTCPConnection -LocalPort 443 -State Listen` |
| 502 | a Caddy jó, az alkalmazás nem fut: `start` |
| 400 a `/m/health` címen | más név van a `Caddyfile`-ban, mint az `on -PublicHost` parancsban |
| otthon nem megy, mobilneten igen | a router nem tudja a saját címét belülről; ez nem hiba. Otthon is mobilnettel, vagy helyi DNS-bejegyzéssel megy |
| mobilneten nem megy, otthon igen | továbbítás, tűzfal (privát hálózat?) vagy CGNAT |
| egyszer csak nem megy | alszik a PC, újraindult és nem jelentkeztél be, vagy változott a nyilvános címed |
| egy fájl nem megy át | feltölteni legfeljebb 25 MB, letölteni legfeljebb 50 MB lehet |
| a párosítás zárolva van | 5 rossz kód után 15 perc szünet arról a címről |
