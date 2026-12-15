import {Library} from '../../media/library';
import type {Item} from '../../media/format';
import published from '../fieldMedia.json';
export const library=new Library(published as Record<string,Item>);
