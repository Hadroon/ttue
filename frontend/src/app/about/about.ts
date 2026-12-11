import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { Header, Footer } from '../shared/components';

@Component({
  selector: 'app-about',
  imports: [TranslocoDirective, RouterLink, Header, Footer],
  templateUrl: './about.html',
  styleUrl: './about.css'
})
export class About {
  // Texts live in i18n under about.*; the lists are numbered keys.
  readonly works = [1, 2, 3, 4, 5];
  readonly planned = [1, 2, 3, 4];
}
