<div class="container">
  <ul class="table_of_contents">
    <li>
      <a href="#adobe_audition">Adobe Audition</a>
    </li>
    <li>
      <a href="#audacity">Audacity</a>
    </li>
    <li>
      <a href="#sony_sound_forge">Sony Sound Forge</a>
    </li>
    <li>
      <a href="#nero_burning_rom">Nero Burning ROM</a>
    </li>
  </ul>
  <div class="delimiter"></div>
  <h2 id="adobe_audition">Adobe Audition</h2>
  <img src="images/help/adobe_audition_1.png" width="898" height="561" alt="Set Markers" title="Set Markers" />
  <img
    loading="lazy"
    src="images/help/adobe_audition_2.png"
    width="898"
    height="561"
    alt="Run Abby Screenshot Reader"
    title="Run Abby Screenshot Reader"
  />
  <img
    loading="lazy"
    src="images/help/adobe_audition_3.png"
    width="898"
    height="561"
    alt="Press Alt+Enter or that button"
    title="Press Alt+Enter or that button"
  />
  <img
    loading="lazy"
    src="images/help/adobe_audition_4.png"
    width="898"
    height="561"
    alt="Select the Markers area"
    title="Select the Markers area"
  />
  <img loading="lazy" src="images/help/adobe_audition_5.png" width="898" height="561" alt="Paste" title="Paste" />

  <div class="delimiter"></div>

  <h2 id="audacity">Audacity</h2>
  <img loading="lazy" src="images/help/audacity_1.jpg" width="900" height="600" alt="Set labels" title="Set labels" />
  <img
    loading="lazy"
    src="images/help/audacity_2.jpg"
    width="900"
    height="600"
    alt="Export labels"
    title="Export labels"
  />
  <img
    loading="lazy"
    src="images/help/audacity_3.jpg"
    width="900"
    height="600"
    alt="Copy-paste labels to the Timings text area"
    title="Copy-paste labels to the Timings text area"
  />

  <div class="delimiter"></div>

  <h2 id="sony_sound_forge">Sony Sound Forge</h2>
  <img
    loading="lazy"
    src="images/help/1.jpg"
    width="900"
    height="600"
    alt="View Regions List"
    title="View Regions List"
  />
  <img
    loading="lazy"
    src="images/help/2.jpg"
    width="900"
    height="600"
    alt="Right click anywhere within Regions List"
    title="Right click anywhere within Regions List"
  />
  <img
    loading="lazy"
    src="images/help/3.jpg"
    width="900"
    height="600"
    alt="Copy/Paste to the regions list field"
    title="Copy/Paste to the regions list field"
  />

  <div class="delimiter"></div>

  <h2 id="nero_burning_rom">Nero Burning ROM</h2>
  <img
    loading="lazy"
    src="images/help/nero_1.jpg"
    width="754"
    height="587"
    alt="Nero Burning ROM timings"
    title="Nero Burning ROM timings"
  />
</div>

<style>
  .container {
    margin-top: 1.5rem;
    padding: 2em;
    background-color: var(--color-surface);
    color: var(--color-text-on-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }

  .table_of_contents {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  /* the page is cream here: links and the focus ring take the ink, as the accent would not show */
  .container a {
    color: var(--color-text-on-surface);
    text-decoration-color: var(--color-border-on-surface);
  }
  .container a:hover {
    text-decoration-color: currentColor;
  }
  .container :global(:focus-visible) {
    outline-color: var(--color-focus-on-light);
  }

  h2 {
    font-size: var(--font-size-heading);
    font-weight: var(--font-weight-strong);
    line-height: 1.25;
    color: var(--color-text-on-surface);
  }

  img {
    display: block;
    margin: 0.75rem 0;
    border: 1px solid var(--color-border-on-surface);
    border-radius: var(--radius);
    /* never wider than the page: the width and height attributes keep the space and the aspect ratio */
    box-sizing: border-box;
    max-width: 100%;
    height: auto;
  }
  @media (max-width: 760px) {
    .container {
      padding: 1em;
    }
  }

  .delimiter {
    margin-top: 4em;
  }
</style>
