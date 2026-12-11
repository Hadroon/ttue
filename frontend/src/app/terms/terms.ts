import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Header, Footer } from '../shared/components';
import { scrollToFragmentOnLoad } from '../shared/utils/scroll-to-fragment';

@Component({
  selector: 'app-terms',
  imports: [RouterLink, Header, Footer],
  templateUrl: './terms.html',
  styleUrl: './terms.css'
})
export class Terms {
  constructor() {
    // Links like /terms#s9 land on that section.
    scrollToFragmentOnLoad();
  }

  // Plain "#id" links resolve against <base href="/"> and would leave the page, so scroll in place.
  jumpTo(event: Event, id: string) {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  }
}
