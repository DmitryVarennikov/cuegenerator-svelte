<script module lang="ts">
  type Step = {
    /** the instruction: shown as the step and used as its screenshot's alt text */
    text: string;
    /** an optional second sentence, shown after the instruction only */
    detail?: string;
    src: string;
    width: number;
    height: number;
  };
  type Section = { id: string; name: string; steps: Step[] };

  // Audacity first: it is free and the one most people use. The ids are the old anchors, kept for existing links.
  const sections: Section[] = [
    {
      id: 'audacity',
      name: 'Audacity',
      steps: [
        {
          text: 'Add a label where each track starts.',
          detail: 'The labels show on a label track under the waveform.',
          src: 'images/help/audacity_1.jpg',
          width: 900,
          height: 600
        },
        {
          text: 'Open the Edit Labels window and click Export… to save the labels as a text file.',
          src: 'images/help/audacity_2.jpg',
          width: 900,
          height: 600
        },
        {
          text: 'Open the text file, copy all its lines and paste them into the Timings box.',
          detail: 'Each line starts with the time of a label in seconds, such as 388.226667.',
          src: 'images/help/audacity_3.jpg',
          width: 900,
          height: 600
        }
      ]
    },
    {
      id: 'adobe_audition',
      name: 'Adobe Audition',
      steps: [
        {
          text: 'Set a marker where each track starts.',
          detail: 'The Markers panel lists them with their Begin times.',
          src: 'images/help/adobe_audition_1.png',
          width: 898,
          height: 561
        },
        {
          text: 'Start a screen text reader, such as ABBYY Screenshot Reader.',
          detail: 'It turns the Markers panel into text you can paste.',
          src: 'images/help/adobe_audition_2.png',
          width: 898,
          height: 561
        },
        {
          text: 'Choose Capture: Area and Send: Text to Clipboard, then press Alt+Enter or click the capture button.',
          src: 'images/help/adobe_audition_3.png',
          width: 898,
          height: 561
        },
        {
          text: 'Drag over the Markers list, from the first marker to the last Begin time.',
          detail: 'Leave out the Label and Begin header.',
          src: 'images/help/adobe_audition_4.png',
          width: 898,
          height: 561
        },
        {
          text: 'Paste the text into the Timings box.',
          detail: 'The screenshot shows the box under its old name, Regions List.',
          src: 'images/help/adobe_audition_5.png',
          width: 898,
          height: 561
        }
      ]
    },
    {
      id: 'sony_sound_forge',
      name: 'Sony Sound Forge',
      steps: [
        {
          text: 'Open View › Regions List (Alt+2).',
          src: 'images/help/1.jpg',
          width: 900,
          height: 600
        },
        {
          text: 'Right-click anywhere in the Regions List and choose Copy onto Clipboard.',
          src: 'images/help/2.jpg',
          width: 900,
          height: 600
        },
        {
          text: 'Paste the list into the Timings box, then delete the header lines above the first region.',
          detail:
            'The first line must be a region, such as 01 00:00:00.00. The screenshot pastes into a text editor first, where the header is easy to delete.',
          src: 'images/help/3.jpg',
          width: 900,
          height: 600
        }
      ]
    },
    {
      id: 'nero_burning_rom',
      name: 'Nero Burning ROM',
      steps: [
        {
          text: "On the Indexes, Limits, Split tab of the track's properties, split the track where each song starts.",
          detail:
            'Then type the times from the Positions list into the Timings box, one per line, from (Start) on, as Nero shows them: 17:44.29.',
          src: 'images/help/nero_1.jpg',
          width: 745,
          height: 587
        }
      ]
    }
  ];
</script>

<article class="help">
  <h1>Precise timings from your audio editor</h1>
  <div class="prose">
    <p>
      The Timings box takes the start time of each track from your audio editor. Put a marker or label where each track
      starts, copy the list and paste it into the box: the times go to the tracks in order, one per line, and replace
      any times written in the tracklist. When the Timings box is empty, the times at the start or end of each tracklist
      line are used.
    </p>
    <p><a href="/">Back to the generator</a></p>
  </div>

  <nav class="table_of_contents" aria-label="Audio editors">
    <ul>
      {#each sections as section (section.id)}
        <li><a href="#{section.id}">{section.name}</a></li>
      {/each}
      <li><a href="#formats">What the Timings box reads</a></li>
    </ul>
  </nav>

  {#each sections as section, s (section.id)}
    <section aria-labelledby={section.id}>
      <h2 id={section.id}>{section.name}</h2>
      <ol class="steps">
        {#each section.steps as step, i (step.src)}
          <li>
            <p class="step">
              {step.text}
              {#if step.detail}<span class="detail">{step.detail}</span>{/if}
            </p>
            <figure>
              <!-- the first screenshot is near the top of the page: only the ones below it wait to be scrolled to -->
              <img
                src={step.src}
                width={step.width}
                height={step.height}
                alt={step.text}
                loading={s === 0 && i === 0 ? undefined : 'lazy'}
              />
            </figure>
          </li>
        {/each}
      </ol>
    </section>
  {/each}

  <section aria-labelledby="formats" class="prose">
    <h2 id="formats">What the Timings box reads</h2>
    <p>
      One start time per line, in track order. The box takes its format from the first line and skips later lines that
      don't match it, so the first line must be a time, not a header or an empty line.
    </p>
    <ul class="formats">
      <li>Audacity labels, in seconds: <code>388.226667 723.213333 2</code></li>
      <li>Adobe Audition markers: <code>Marker 02 0:09.623</code> or <code>Marker 02 00:12:56:32</code></li>
      <li>Sound Forge regions: <code>01 00:07:16.57 00:07:16.57 00:00:00.00</code></li>
      <li>Nero or Winamp positions: <code>17:44.29</code></li>
      <li>Cue times, minutes:seconds:frames: <code>03:23:00</code></li>
    </ul>
    <p>
      A time without frames, such as <code>3:23</code>, is not read here: write it as <code>03:23:00</code>, or put the
      times in the tracklist instead. If the box has fewer times than there are tracks, the rest keep the time from
      their tracklist line.
    </p>
  </section>
</article>

<style>
  .help {
    margin-top: 1.5rem;
    padding: 2rem;
    background-color: var(--color-surface);
    color: var(--color-text-on-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }

  /* text keeps a reading measure (about 65 to 75 characters a line); the screenshots may take the whole width */
  .prose,
  .step,
  .table_of_contents {
    max-width: 36em;
  }

  h1 {
    margin: 0 0 1rem;
    font-size: 1.5rem;
    font-weight: var(--font-weight-strong);
    line-height: 1.25;
    text-wrap: balance;
  }
  h2 {
    margin: 3rem 0 1rem;
    font-size: var(--font-size-heading);
    font-weight: var(--font-weight-strong);
    line-height: 1.25;
    color: var(--color-text-on-surface);
  }
  p {
    margin: 0 0 1rem;
  }

  /* the page is cream here: links and the focus ring take the ink, as the accent would not show */
  .help a {
    color: var(--color-text-on-surface);
    text-decoration-color: var(--color-border-on-surface);
  }
  .help a:hover {
    text-decoration-color: currentColor;
  }
  .help :global(:focus-visible) {
    outline-color: var(--color-focus-on-light);
  }

  .table_of_contents {
    margin: 1.5rem 0 0;
    padding: 1rem 0 0;
    border-top: 1px solid var(--color-border-on-surface);
  }
  .table_of_contents ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .steps {
    margin: 0;
    padding: 0 0 0 1.5rem;
  }
  .steps > li {
    margin: 0 0 2rem;
    padding-left: 0.25rem;
  }
  .steps > li::marker {
    font-weight: var(--font-weight-strong);
    font-variant-numeric: tabular-nums;
  }
  .step {
    margin: 0 0 0.75rem;
  }
  .detail {
    display: block;
    color: var(--color-text-on-surface);
    font-size: var(--font-size-label);
  }

  figure {
    margin: 0;
  }
  img {
    display: block;
    border: 1px solid var(--color-border-on-surface);
    border-radius: var(--radius);
    /* never wider than the page: the width and height attributes keep the space and the aspect ratio */
    box-sizing: border-box;
    max-width: 100%;
    height: auto;
  }

  code {
    font-family: var(--font-mono);
    font-size: 0.875em;
    overflow-wrap: anywhere;
  }
  .formats {
    margin: 0 0 1rem;
    padding-left: 1.25rem;
  }
  .formats li {
    margin-bottom: 0.25rem;
  }

  @media (max-width: 760px) {
    .help {
      padding: 1rem;
    }
    .steps {
      padding-left: 1.25rem;
    }
  }
</style>
