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
    margin-top: 2em;
    padding: 2em;
    background-color: var(--primary-color);
    border: 1px solid #000;
    border-radius: 0.3em;
  }

  .table_of_contents {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .table_of_contents li a {
    color: var(--tertiary-color);
  }
  /* the page is cream here: the accent ring would not show */
  .container :global(:focus-visible) {
    outline-color: var(--focus-ring-color-on-light);
  }

  h2 {
    font-size: 22px;
    color: var(--tertiary-color);
  }

  img {
    margin: 10px 0;
    border: 1px solid #000;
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
