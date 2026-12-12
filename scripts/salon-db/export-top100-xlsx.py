# instagram_top100 뷰를 서식 있는 엑셀 파일로 내보냄 (인스타·네이버 링크 클릭 가능)
# 사용: uv run --with openpyxl python export-top100-xlsx.py [출력경로]
import csv
import io
import os
import subprocess
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo

out = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/salon-db/export/top100-instagram.xlsx')
db = os.environ.get('SALON_DB_URL', 'salon_db')
q = """select rank, kind, name, handle, city, district, score, account_type, followers, media,
          posts_90d, last_post, story_24h, highlights, naver_visitor + naver_blog as naver_reviews,
          naver_booking, phone, naver_url, ig_fetched
       from instagram_top100 order by rank"""
rows = list(csv.DictReader(io.StringIO(subprocess.check_output(['psql', db, '--csv', '-c', q], text=True))))

KIND = {'hair': '미용실', 'derm': '피부과', 'plastic': '성형외과'}
cols = [
    ('순위', 6), ('업종', 9), ('업체명', 26), ('인스타', 24), ('지역', 14), ('점수', 7),
    ('계정 유형', 13), ('팔로워', 10), ('게시물 수', 10), ('최근 90일 게시 (최근 12개 중)', 13),
    ('마지막 게시일', 13), ('24시간 내 스토리', 10), ('하이라이트', 10), ('네이버 리뷰 (방문자+블로그)', 14),
    ('네이버 예약', 10), ('전화', 15), ('네이버 플레이스', 13), ('인스타 수집일', 13),
]

wb = Workbook()
ws = wb.active
ws.title = 'Top 100'
ws.append([c for c, _ in cols])
link = Font(color='0563C1', underline='single')
for r in rows:
    ws.append([
        int(r['rank']), KIND[r['kind']], r['name'], '@' + r['handle'], f"{r['city']} {r['district']}",
        float(r['score']), r['account_type'], int(r['followers']), int(r['media']), int(r['posts_90d']),
        r['last_post'], 'O' if r['story_24h'] == 't' else '', int(r['highlights']), int(r['naver_reviews']),
        'O' if r['naver_booking'] == 't' else '', r['phone'] or '', '열기' if r['naver_url'] else '', r['ig_fetched'],
    ])
    i = ws.max_row
    ws.cell(i, 4).hyperlink = f"https://www.instagram.com/{r['handle']}/"
    ws.cell(i, 4).font = link
    if r['naver_url']:
        ws.cell(i, 17).hyperlink = r['naver_url']
        ws.cell(i, 17).font = link

# 날짜는 실제 날짜 값으로
from datetime import date
for i in range(2, ws.max_row + 1):
    for c in (11, 18):
        v = ws.cell(i, c).value
        if v:
            ws.cell(i, c).value = date.fromisoformat(v)
            ws.cell(i, c).number_format = 'yyyy-mm-dd'
    for c in (8, 9, 14):
        ws.cell(i, c).number_format = '#,##0'
    ws.cell(i, 6).number_format = '0.0'
    for c in (12, 15):
        ws.cell(i, c).alignment = Alignment(horizontal='center')

head_fill = PatternFill('solid', fgColor='F3F3F3')
for c, (_, w) in enumerate(cols, start=1):
    cell = ws.cell(1, c)
    cell.font = Font(bold=True)
    cell.fill = head_fill
    cell.alignment = Alignment(wrap_text=True, vertical='top')
    ws.column_dimensions[get_column_letter(c)].width = w
ws.row_dimensions[1].height = 32
ws.freeze_panes = 'D2'

ref = f"A1:{get_column_letter(len(cols))}{ws.max_row}"
t = Table(displayName='Top100', ref=ref)
t.tableStyleInfo = TableStyleInfo(name='TableStyleLight1', showRowStripes=False)
ws.add_table(t)

os.makedirs(os.path.dirname(out), exist_ok=True)
wb.save(out)
print(out, len(rows), 'rows')
