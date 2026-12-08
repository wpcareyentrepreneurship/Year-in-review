# 2026 Year in Review flipbook

An interactive web flipbook of the 2026 Year in Review from the Center for Entrepreneurship & New Business Design at the W. P. Carey School of Business, Arizona State University.

## What it does

- Turns pages with a 3D page flip. You can drag a corner, swipe, click the arrows or use the arrow keys.
- On wide screens it shows two-page spreads, and on phones and tablets held upright it shows one page at a time. The layout adjusts when the screen is resized or rotated.
- Contents panel with page previews.
- Zoom with pinch, the scroll wheel or a double-click.
- Text version of every page, which is easier to read on a phone and works with screen readers.
- Clickable links on the back page and in the "Inside this report" list on page 2.
- Links to a specific page (for example `#page=8` opens the New Venture Challenge).
- Share, PDF download, full screen and auto-play.

## Hosting on GitHub Pages

1. Create a new repository on GitHub and upload everything in this folder, including the hidden `.nojekyll` file.
2. In the repository, go to **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, then click **Save**.
4. After a minute or two the site is live at `https://<username>.github.io/<repository-name>/`.

Note: a GitHub Pages site can be viewed by anyone with the link.

## Updating the report

1. Replace `CfE_2026_Year_in_Review.pdf` with the new PDF (keep the file name).
2. Re-export the page images into `assets/pages/`, using the names `p01-md.webp` (1100 px wide), `p01-lg.webp` (2200 px wide) and `p01-th.webp` (320 px wide) for each page.
3. If any wording changed, update the matching page in `assets/js/content.js` so the text version stays the same as the PDF.

## Files

- `index.html`: the page
- `assets/css/style.css`: layout and ASU brand styling
- `assets/js/flipbook.js`: page flip, zoom, contents and text version
- `assets/js/content.js`: page titles, text version and link positions
- `assets/pages/`: page images
- `assets/img/`: logo, icons and the social share image

The design follows the ASU brand guide (https://brandguide.asu.edu/): ASU colors only, Arial, no italics or all caps, and Font Awesome Free icons (CC BY 4.0).
