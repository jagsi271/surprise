# Mohalla · मोहल्ला

**How a campus remakes its neighbourhood.** A playable toy model of *studentification* in an Indian city.

A university sits on the main road. Every quarter for twenty years (2026 to 2046), each landlord in the lanes around it asks one question: does a floor earn more from a family, or as student beds? You set the rules (hostel places, rent control, zoning, a height limit, a metro station, a coaching economy) and watch paying-guest houses, photostat shops, Maggi points and coaching hoardings spread out from the campus gate.

Tap any building to read its story: who built it, when the tenant families left, when the front room became a photostat shop.

## What you can do

- **Play the twenty years** and change the rules mid-run. The past stays as it happened.
- **Switch lenses:** street view, land use, rent, and *who lives here* (families versus students). Day and night.
- **Read the stories feed**, filter it, and jump to any plot.
- **Watch the numbers:** bed rent and family rent in 2026 rupees, households remaining, beds short, land-use mix, and what the shop fronts sell.
- **Compare scenarios** with presets: Hostels first, Admissions boom, Metro arrives, Rent control, Protect families.
- **Share a run:** the link carries the neighbourhood and the rules, so the same link always grows the same mohalla.
- **Download a run as CSV** (quarterly series plus every event) for teaching or a seminar slide.
- Works on a phone or tablet, installs as an app, and runs offline after the first visit.

## Honest caveats

Every number is illustrative. The model is not calibrated to any real place and is not evidence about one. It is a thinking tool: which rule changes who gets to stay? The **About** tab explains each mechanism in plain words.

## Run it

It is a static site with no build step and no dependencies.

- **Online:** GitHub Pages, from the `main` branch, root folder.
- **Locally:** open a terminal in this folder and run `python3 -m http.server 8000`, then visit http://localhost:8000. (Opening `index.html` directly also works, minus offline mode.)

## Files

| File | What it does |
| --- | --- |
| `index.html`, `style.css` | Page and layout; side panel on wide screens, bottom sheet on phones and portrait tablets |
| `js/sim.js` | The model: world generation, landlords, rents, shops, events. Pure JavaScript; also runs in Node |
| `js/render.js` | Isometric canvas renderer: buildings, water tanks, coaching hoardings, metro, people, night lights |
| `js/app.js` | Controls, charts, stories, plot cards, touch and pinch, share links, CSV |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Offline support and install-as-app |

Test the model headlessly:

```
node -e "const M=require('./js/sim.js');const w=M.createWorld('ber-1234',{metro:true});while(M.step(w));console.log(M.summary(w))"
```

## Reading

- Smith, D. P. & Holt, L. (2007). Studentification and 'apprentice' gentrifiers within Britain's provincial towns and cities. *Environment and Planning A*, 39(1), 142–161. https://doi.org/10.1068/a38476
- Sage, J., Smith, D. P. & Hubbard, P. (2012). The diverse geographies of studentification. *Housing Studies*, 27(8), 1057–1078. https://doi.org/10.1080/02673037.2012.728570
- Nakazawa, T. (2017). Expanding the scope of studentification studies. *Geography Compass*, 11(1). https://doi.org/10.1111/gec3.12300

## Credits

Everything is drawn in code; there are no images or outside data. Fonts: [Fraunces](https://github.com/undercasetype/Fraunces) and [Inter](https://github.com/rsms/inter), both under the SIL Open Font License (copies in `fonts/`). People's and shops' names are generated at random. No analytics, no tracking.
